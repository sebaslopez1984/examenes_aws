# ☁️ Dominio 2: Diseñar arquitecturas resilientes (26%)

**Examen:** AWS Certified Solutions Architect – Associate (`SAA-C03`)  
**Peso oficial en el examen:** **26%** (el segundo dominio de mayor peso).

En **`SAA-C03`**, diseñar una arquitectura **resiliente** significa asegurarse de que el sistema **no pierda mensajes ni pedidos ante picos de tráfico** (desacoplamiento), **tolere la caída completa de una Zona de Disponibilidad o una Región** sin intervención manual (alta disponibilidad + failover automático) y **cumpla objetivos estrictos de RTO y RPO** (Disaster Recovery).

---

## 1. Arquitecturas Desacopladas y Basadas en Eventos (*Loose Coupling*)

> **🎯 Regla de oro en `SAA-C03`:** Si el componente A llama directamente de forma síncrona al componente B y el componente B se cae o se satura en un pico de ventas (ej. Black Friday), **se pierden pedidos**. Para evitarlo, **SIEMPRE metés una capa de desacoplamiento en el medio (`SQS`, `SNS`, `EventBridge` o `Kinesis`)**.

### 1.1 Amazon SQS (Simple Queue Service) a Fondo
Es el servicio número 1 del examen para **desacoplar productores y consumidores** mediante una cola (*pull / polling*).

| Tipo de Cola | Rendimiento (Throughput) | Orden y Duplicados | Cuándo elegirla en el examen |
| :--- | :--- | :--- | :--- |
| **SQS Standard** *(por defecto)* | **Ilimitado** (casi infinito). | **Mejor esfuerzo (*Best-effort ordering*)** y entrega **al menos una vez (*At-least-once*)**: puede llegar algún mensaje duplicado o desordenado. | Cuando el volumen es masivo y tu aplicación es **idempotente** (tolera duplicados eventuales). |
| **SQS FIFO** *(First-In-First-Out)* *(el nombre DEBE terminar en `.fifo`)* | Hasta **3.000 msg/seg** con *batching* (o 300 msg/seg sin batching; más con High Throughput mode). | **Orden estricto garantizado** (dentro de cada `MessageGroupId`) y procesamiento **exactamente una vez (*Exactly-once*)** (usa `MessageDeduplicationId` con ventana de 5 min). | Cuando el enunciado dice **"preservar el orden exacto de las transacciones bancarias/pedidos"** y **"sin duplicados"**. |

#### 🔧 Los 4 Parámetros de SQS que SIEMPRE caen en `SAA-C03`:
1. **Visibility Timeout (Tiempo de espera de visibilidad):**
   * Por defecto es **30 segundos** (máximo 12 horas).
   * Cuando un consumidor (EC2 o Lambda) toma un mensaje de la cola, el mensaje se vuelve **invisible** para los demás consumidores durante ese tiempo.
   * **⚠️ Trampa de examen:** *"Los mensajes se están procesando dos veces (duplicados) porque la tarea tarda 3 minutos y el Visibility Timeout está en 30 segundos"*. **Solución:** Aumentar el **Visibility Timeout** (ej. a 5 minutos; si el consumidor es **AWS Lambda**, el Visibility Timeout de SQS debe ser al menos **6 veces** el timeout de la función Lambda) o usar la API `ChangeMessageVisibility` dinámicamente.
2. **Dead-Letter Queue (DLQ — Cola de mensajes fallidos):**
   * Si un mensaje falla repetidamente (alcanza el `MaximumReceives` configurado en la *Redrive Policy*), SQS lo saca de la cola principal y lo mueve a la **DLQ** para **aislarlo y analizar por qué falló sin bloquear la cola ni perder el mensaje**.
   * *Detalle:* La DLQ de una cola FIFO también debe ser FIFO; la de una Standard debe ser Standard.
3. **Long Polling (`ReceiveMessageWaitTimeSeconds` de 1 a 20 seg):**
   * En vez de preguntar mil veces por segundo si hay mensajes y recibir respuestas vacías (*Short Polling* = **0 seg**), el consumidor espera hasta **20 segundos** a que llegue un mensaje.
   * **Frase gatillo:** *"Reducir la cantidad de respuestas vacías, bajar el uso de CPU de las instancias consumidoras y **reducir el costo de llamadas API en SQS**"* → Activar **Long Polling**.
4. **Delay Queue vs. Message Timer:**
   * Posponen la visibilidad de mensajes nuevos hasta **15 minutos** (*Delay Queue* aplica a toda la cola; *Message Timer* a un mensaje puntual).
   * **Retención de mensajes en SQS:** por defecto **4 días**, mínimo **1 minuto**, máximo **14 días**. Tamaño máximo de mensaje: **256 KB** (para archivos más grandes se usa *SQS Extended Client Library for Java* que guarda el payload en **S3**).

### 1.2 Patrón Fan-Out (`SNS` + `SQS`) y Filtrado de Mensajes

> **Analogía rápida:** Imaginá una **estación de radio** (Amazon SNS) conectada a varios **buzones de correo independientes** (colas Amazon SQS).

El objetivo de este patrón es que **un solo evento** (ej. *"el cliente compró"*) dispare varias tareas en paralelo hacia distintos microservicios, sin que dependan entre sí ni pierdan datos si alguno se cae.

#### El Problema de Examen

Cuando un cliente hace una compra, necesitás enviar el **mismo evento** simultáneamente al servicio de **Facturación**, al de **Inventario** y al de **Despacho**, asegurando que:

> **Si el servicio de Facturación se cae durante 2 horas, no pierda ningún mensaje y los procese al volver.**

* ¿Por qué fallan las alternativas simples?

| Alternativa | ¿Por qué NO alcanza? |
| :--- | :--- |
| **Solo `Amazon SQS` (una única cola)** | Funciona como una fila donde el primero que llega toma el mensaje y lo borra. Si Facturación lee el mensaje primero, **Inventario y Despacho nunca lo reciben**. |
| **Solo `Amazon SNS` (enviando por HTTP)** | Funciona como un megáfono: empuja (*push*) el mensaje una vez. Si Facturación está caído más allá de los reintentos de SNS, **el mensaje se pierde** porque no hay buffering independiente. |


#### La Solución Ganadora: Patrón Fan-Out (`SNS` + `SQS`)

Al combinar ambos servicios obtenés **distribución masiva** (SNS) + **almacenamiento temporal seguro** (SQS):

```mermaid
flowchart LR
  PROD[Microservicio de Ventas] -->|Publica 1 sola vez| SNS((Amazon SNS Topic))
  SNS -->|Copia 1| SQS1[Cola SQS: Facturación] --> C1[Workers Facturación]
  SNS -->|Copia 2| SQS2[Cola SQS: Inventario] --> C2[Workers Inventario]
  SNS -->|Copia 3 - Filtrada| SQS3[Cola SQS: Fraude] --> C3[Workers Fraude]
```

1. **Publicás 1 sola vez:** El microservicio de Ventas envía el evento a un único **Tópico de Amazon SNS**. No necesita saber cuántos servicios existen ni si están encendidos o caídos.
2. **SNS duplica el mensaje:** SNS empuja (*push*) una copia idéntica hacia **una cola SQS dedicada para cada servicio**.
3. **Buffering independiente:** Si Facturación se cae por 2 horas, sus mensajes se acumulan en su propia cola SQS mientras Inventario y Despacho siguen funcionando normalmente. Cuando Facturación vuelve, procesa todo lo pendiente sin perder una sola venta.


####  Dos Extras Clave para el Examen

##### SNS Message Filtering (Filtrado por JSON)
*¿Cuándo usarlo?** Si la cola de **Fraude** solo necesita recibir compras mayores a USD 10.000.
*¿Cómo funciona?** Configurás una **SNS Subscription Filter Policy (JSON)** en la suscripción de esa cola.
*Ventaja:** Evitás crear múltiples tópicos SNS o escribir código extra de filtrado en los *workers*.

##### SNS FIFO + SQS FIFO
*¿Cuándo usarlo?** Cuando necesitás **Fan-Out + orden estricto + deduplicación** (procesamiento exacto sin duplicados).
*¿Cómo funciona?** Conectás un **SNS FIFO Topic** a múltiples **SQS FIFO Queues**.


#### ⚡ Resumen en una línea (SAA-C03)

> *"Enviar el mismo evento a múltiples microservicios al mismo tiempo + ninguno puede perder mensajes si se cae"* → **SNS Topic → múltiples colas SQS (Patrón Fan-Out)**.

### 1.3 Comparativa Definitiva: `SQS` vs. `SNS` vs. `EventBridge` vs. `Kinesis`

| Servicio | Modelo | Caso de Uso Típico en `SAA-C03` |
| :--- | :--- | :--- |
| **Amazon SQS** | Cola (*Pull / Polling*) 1 a 1 | Desacoplar web tier de worker tier; amortiguar picos (*buffering*); escalar un Auto Scaling Group según el largo de la cola (`ApproximateNumberOfMessagesVisible`). |
| **Amazon SNS** | Pub/Sub (*Push*) 1 a muchos | Enviar alertas inmediatas (SMS, Email, Push móvil, HTTP, Lambda) o hacer **Fan-Out** hacia varias colas SQS. |
| **Amazon EventBridge** | Bus de eventos serverless con reglas avanzadas | • Reaccionar a **eventos nativos de servicios de AWS** (ej. cambio de estado de EC2, hallazgo de GuardDuty, subida a S3).<br/>• **Tareas programadas (*Cron / Rate schedules*)** para disparar Lambda/ECS/Step Functions a cierta hora.<br/>• Integrar **eventos de socios SaaS externos** (Zendesk, Datadog, Shopify).<br/>• Cuenta con **Schema Registry** y **Archive & Replay** (guardar eventos históricos y volver a reproducirlos). |
| **Amazon Kinesis Data Streams** | Streaming en tiempo real a gran escala | Ingesta continua de millones de eventos por segundo (clickstreams, telemetría IoT, logs financieros) donde **múltiples aplicaciones consumidoras leen el flujo en tiempo real** y necesitás **reproducir datos (*replay*) hasta por 365 días** (por defecto retiene 24 h). Orden garantizado a nivel de *Shard* (`PartitionKey`). |
| **Amazon Data Firehose** *(antes Kinesis Firehose)* | Entrega ETL *near real-time* totalmente gestionada | Capturar datos de streaming, **transformarlos al vuelo con Lambda** (o convertirlos a Parquet/ORC) y **entregarlos automáticamente en `S3`, `Redshift`, `OpenSearch` o `Splunk`** sin escribir código consumidor. *(Ojo: es near real-time —buffer mínimo de 60 s o 1 MB—, no para lectura en sub-segundos).* |
| **Amazon MQ** | Broker gestionado (`ActiveMQ` / `RabbitMQ`) | **Migración *Lift & Shift* a la nube** de aplicaciones empresariales que ya usan protocolos estándar como **AMQP, MQTT, STOMP, OpenWire o JMS** y donde **no querés reescribir el código** para usar SQS/SNS. |

> **🎯 Truco letal de examen (`SQS/SNS` vs. `Amazon MQ`):**
> * ¿Aplicación nueva *cloud-native* o permite cambiar a APIs de AWS? → **`SQS` / `SNS`**.
> * ¿Migración desde *on-premises* que usa protocolos **MQTT / AMQP / JMS / RabbitMQ / ActiveMQ** y pide **no modificar el código**? → **`Amazon MQ`** (en configuración Multi-AZ con *Active/Standby broker*).

---

## 2. Balanceo de Carga, Auto Scaling y Enrutamiento Global Resiliente

### 2.1 Elastic Load Balancing: `ALB` vs. `NLB` vs. `GWLB`

| Característica / Escenario | Application Load Balancer (`ALB`) | Network Load Balancer (`NLB`) | Gateway Load Balancer (`GWLB`) |
| :--- | :--- | :--- | :--- |
| **Capa OSI y Protocolos** | **Capa 7** (`HTTP`, `HTTPS`, `gRPC`, `WebSockets`) | **Capa 4** (`TCP`, `UDP`, `TLS`) | **Capa 3** (Paquetes IP — protocolo `GENEVE` en puerto `6081`) |
| **Enrutamiento inteligente** | Por **URL path** (`/api`, `/img`), **Host header** (`app1.com`), **Query string**, **HTTP Headers** o método HTTP. | Por IP y puerto de forma ultra rápida (millones de req/seg con latencia de microsegundos). | Transparente: envía **todo** el tráfico a una flota de firewalls virtuales para inspección antes de seguir a destino. |
| **IPs Estáticas / Elastic IP** | **NO tiene IP fija** (se accede siempre por nombre DNS). Si necesitás IP fija delante de un ALB, ponés un **NLB** o **AWS Global Accelerator** adelante. | **SÍ permite 1 IP estática (Elastic IP) por cada AZ**. *(Frase gatillo: "los clientes corporativos exigen poner en whitelist IPs fijas").* | No aplica (usa *GWLB Endpoints*). |
| **Integración con AWS WAF** | **SÍ** (directa). | **NO** (salvo que pongas un ALB detrás). | No aplica (él mismo orquesta firewalls). |
| **Preservar IP del cliente** | Agrega el encabezado **`X-Forwarded-For`** (además de `X-Forwarded-Proto` y `X-Forwarded-Port`). | Preserva la **IP de origen real del cliente** a nivel paquete TCP (si el Target Group es por instancia o con Proxy Protocol v2). | Transparente al paquete original. |

#### ⚙️ Configuraciones Críticas de ELB que preguntan en el examen:
* **Cross-Zone Load Balancing (Balanceo entre zonas):**
  * Reparte el tráfico de manera uniforme entre **todas las instancias de todas las AZs habilitadas**, aunque una AZ tenga 2 instancias y otra tenga 8.
  * En **ALB** viene **activado por defecto y es GRATIS** (no se cobra transferencia entre AZs).
  * En **NLB** y **GWLB** viene **desactivado por defecto** y, si lo activás, **se cobra la transferencia de datos entre AZs**.
* **Connection Draining / Deregistration Delay:**
  * Tiempo que el balanceador espera (por defecto **300 segundos**, configurable de 1 a 3600 s) para que una instancia que se está dando de baja o está *unhealthy* **termine de responder las solicitudes en curso** antes de cerrarle la conexión, dejando de enviarle solicitudes nuevas de inmediato.
* **Sticky Sessions (Afinidad de sesión / *Session Affinity*):**
  * Usa cookies (`AWSALB` o cookies de aplicación) en ALB para que el mismo usuario caiga siempre en la misma instancia EC2.
  * **⚠️ Trampa de resiliencia:** Si guardás la sesión localmente en la memoria de la EC2 con Sticky Sessions y esa EC2 muere, **el usuario pierde la sesión (ej. se le vacía el carrito de compras)**. Para que la arquitectura sea verdaderamente *stateless* y resiliente, **sacá el estado de sesión de la EC2 y guardalo en `Amazon ElastiCache (Redis)` o `Amazon DynamoDB`**.

### 2.2 Amazon EC2 Auto Scaling Groups (ASG)
* **Políticas de Escalado Dinámico (¿Cuál elegir?):**
  1. **Target Tracking Scaling (Seguimiento de destino):** La más simple y recomendada. *"Quiero que el promedio de CPU del grupo se mantenga siempre en el **60%**"*, o *"Quiero mantener 1.000 peticiones por cada objetivo del ALB (`RequestCountPerTarget`)"*.
  2. **Step Scaling (Escalado por pasos):** Agrega o quita distinta cantidad de instancias según la magnitud de la alarma (ej. si CPU > 70% suma 2 instancias; si CPU > 90% suma 5 instancias).
  3. **Scheduled Scaling (Escalado programado):** Para patrones **conocidos y predecibles** (ej. todos los viernes a las 8:55 AM escalar a 20 instancias porque a las 9:00 AM entran todos los empleados).
  4. **Predictive Scaling (Escalado predictivo):** Usa **Machine Learning** para analizar el historial de tráfico cíclico (diario/semanal) y lanzar instancias **por adelantado** antes de que llegue el pico previsto.
* **Escalado de un ASG basado en una cola SQS (¡Pregunta clásica!):**
  * No escales los *workers* que consumen una cola SQS mirando solo el CPU de las instancias.
  * La buena práctica de AWS es calcular el **Backlog per instance** (dividiendo la métrica **`ApproximateNumberOfMessagesVisible`** de SQS por la cantidad de instancias en servicio del ASG) mediante una **métrica personalizada de CloudWatch** y usar una política de **Target Tracking**.
* **Lifecycle Hooks (Ganchos del ciclo de vida):**
  * Permiten **pausar** una instancia justo cuando se está lanzando (`Pending:Wait`) para instalar/configurar algo antes de que reciba tráfico, o **justo antes de que se termine (`Terminating:Wait`)** para **extraer logs finales o volcar datos a S3** antes de que el ASG la destruya.
* **Health Checks del ASG (EC2 vs. ELB):**
  * Por defecto, el ASG solo mira los **EC2 Status Checks** (si la máquina virtual sigue prendida).
  * **Trampa de examen:** *"La aplicación web adentro de la instancia EC2 se colgó y devuelve error 500, el ALB la marca como `Unhealthy`, pero el Auto Scaling Group NO la reemplaza"*. **Solución:** Cambiar el tipo de comprobación de salud del ASG a **`ELB Health Check`** para que el ASG termine y reemplace cualquier instancia que el balanceador marque como no saludable.

### 2.3 Amazon Route 53 y AWS Global Accelerator

#### 🌐 Políticas de Enrutamiento de Route 53 en Escenarios Reales:
| Política | Caso de uso exacto en el examen |
| :--- | :--- |
| **Failover (Conmutación por error)** | **Activo-Pasivo (Disaster Recovery):** Envía el 100% del tráfico al recurso Primario; si el **Health Check** del primario falla, conmuta automáticamente al Secundario (ej. una página estática de mantenimiento en S3 o una región de respaldo). |
| **Latency (Latencia)** | **Activo-Activo global buscando velocidad:** Dirige al usuario a la Región de AWS que tenga el **menor tiempo de respuesta de red (latencia)** para él. |
| **Geolocation (Geolocalización)** | Enruta según el **continente, país o estado** desde donde conecta el usuario. Ideal para **restricciones legales de contenido, derechos de transmisión o idioma local**. *(¡Acordate siempre de configurar un registro **`Default`** por si entra alguien de un país no listado!).* |
| **Geoproximity (Geoproximidad)** | Enruta según distancia geográfica pero permite expandir o contraer el radio de alcance de una región ajustando un valor numérico llamado **`Bias` (sesgo)** (de `-99` a `+99`). |
| **Weighted (Ponderado)** | Asigna pesos/porcentajes (ej. 95% a la versión v1 y 5% a la versión v2) para **despliegues Blue/Green o pruebas Canary/A-B**. |
| **Multi-Value Answer** | Devuelve hasta **8 direcciones IP saludables** al azar en la respuesta DNS (un "balanceador del lado del cliente" liviano con Health Checks, pero no reemplaza a un ELB). |

* **`Alias Record` vs. `CNAME Record` en Route 53 (¡Cae siempre!):**
  * **`Alias`** es específico de AWS, **GRATIS** para consultas hacia recursos de AWS, detecta cambios de IP automáticamente y **SÍ funciona en el nodo raíz del dominio (*Zone Apex / Root domain*, ej. `example.com`)**. Apunta a CloudFront, ALB/NLB, API Gateway, S3 Website, Global Accelerator u otro registro de la misma zona. *(Nota: Un Alias **NO** puede apuntar a la IP de una instancia EC2 directa).*
  * **`CNAME`** cobra por cada consulta DNS, apunta a cualquier nombre de dominio externo, pero **NO se puede usar en el Zone Apex (`example.com`)**, solo en subdominios (`www.example.com`).

#### ⚡ Route 53 Hybrid DNS: Inbound vs. Outbound Endpoints
Cuando conectás tu red *on-premises* con AWS (vía Direct Connect o VPN) y necesitás resolver nombres de dominio privados entre ambos mundos usando **Route 53 Resolver**:
* **Inbound Endpoint (Entrada HÁCIA AWS):** Permite que los servidores DNS **on-premises** consulten y resuelvan dominios privados alojados en **Route 53 Private Hosted Zones** dentro de AWS.
* **Outbound Endpoint (Salida DESDE AWS):** Permite que las instancias EC2 **dentro de la VPC** consulten y resuelvan dominios internos (`corp.local`) alojados en los servidores DNS **on-premises** (usando *Forwarding Rules*).

#### 🚀 AWS Global Accelerator vs. Amazon CloudFront
| Característica | Amazon CloudFront (CDN) | AWS Global Accelerator |
| :--- | :--- | :--- |
| **¿Qué hace?** | **Cachea contenido** (estático y dinámico HTTP/HTTPS) en más de 400 *Edge Locations* cerca del usuario. | **NO cachea contenido**. Otorga **2 direcciones IP estáticas Anycast globales**; el tráfico entra al borde de AWS más cercano y viaja por la fibra privada de AWS hasta tus ALB, NLB o EC2 en varias regiones. |
| **Protocolos** | Solo `HTTP` / `HTTPS` | **`TCP` y `UDP`** (gaming, IoT, VoIP, finanzas, además de HTTP). |
| **Cuándo elegirlo en `SAA-C03`** | *"Cachear imágenes/videos/APIs web para reducir la carga del servidor origen y bajar la latencia"*. | *"Aplicación TCP/UDP no-HTTP", "los clientes necesitan **2 IPs fijas globales** en su firewall" o "**failover multi-región en menos de 1 minuto** sin depender del caché TTL de DNS de los clientes"*. |

---

## 3. Alta Disponibilidad en Almacenamiento, Bases de Datos y Redes Híbridas

### 3.1 Resiliencia en Bases de Datos: Multi-AZ vs. Read Replicas vs. Aurora Global Database

| Configuración | Propósito Principal | Cómo se replica y qué pasa ante un fallo |
| :--- | :--- | :--- |
| **RDS Multi-AZ (Standby Instance)** | **Alta Disponibilidad (HA) y Recuperación ante Desastres dentro de la Región** | Replicación **SÍNCRONA** a una instancia *standby* en otra AZ. La standby **NO recibe tráfico de lectura**. Si la principal falla, AWS hace **failover automático** (cambiando el DNS en ~60-120 seg) sin que cambies la cadena de conexión en tu app. |
| **RDS Multi-AZ DB Cluster** *(con 2 instancias standby legibles)* | **HA + Baja latencia de escritura + Capacidad de lectura adicional** | Replicación **semisíncrona** a 2 instancias standby en distintas AZs que **SÍ pueden atender lecturas**. Failover más rápido (~35 seg). |
| **RDS Read Replicas** | **Escalar el rendimiento de LECTURA** (*scale out reads*) o DR entre regiones | Replicación **ASÍNCRONA** (dentro de la misma región o **Cross-Region**). Tu app debe conectarse al endpoint de lectura para los reportes/consultas. Si la principal muere, el failover **NO es automático**: tenés que **promover manualmente** la Read Replica a base principal. |
| **Amazon Aurora** *(Arquitectura por defecto)* | **Alta Disponibilidad nativa en 3 AZs** | Guarda automáticamente **6 copias de tus datos repartidas en 3 AZs** en un volumen compartido que se autorrepara. Soporta hasta **15 Aurora Replicas** que comparten el mismo almacenamiento (failover en < 30 seg). |
| **Amazon Aurora Global Database** | **Disaster Recovery Multi-Región con RTO/RPO mínimos y lecturas globales** | 1 Región Primaria (lectura/escritura) + hasta 5 Regiones Secundarias de solo lectura con replicación física en **menos de 1 segundo (`RPO ~ 1 s`)**. Si cae toda la Región Primaria, podés promover una Región Secundaria en **menos de 1 minuto (`RTO < 1 min`)**. |
| **DynamoDB Global Tables** | **NoSQL Multi-Región Activo-Activo** | Replicación bidireccional en múltiples regiones donde **pueden escribir y leer en cualquiera de las regiones simultáneamente** con latencia de un dígito de milisegundo (requiere *DynamoDB Streams* activado). |

### 3.2 Resiliencia en Redes: NAT Gateway HA y Conectividad Híbrida (Direct Connect + VPN)
* **Cómo hacer un `NAT Gateway` altamente disponible (¡Trampa frecuente!):**
  * Un **NAT Gateway** es resiliente dentro de **1 sola AZ**.
  * Si creás 1 solo NAT Gateway en la `AZ-A` y lo usás desde las subredes privadas de `AZ-A` y `AZ-B`, cuando se caiga la `AZ-A`, las instancias de la `AZ-B` **se quedan sin salida a Internet**.
  * **Solución correcta en `SAA-C03`:** Crear **1 NAT Gateway en CADA Zona de Disponibilidad** y configurar la tabla de rutas de cada subred privada para que salga por el NAT Gateway de su misma AZ.
* **Resiliencia en `AWS Direct Connect (DX)` (Conexión física dedicada):**
  * Una sola línea de Direct Connect **NO está cifrada por defecto** y **NO es redundante** (si una excavadora corta la fibra óptica, perdés la conexión). No se levanta rápido (tarda semanas/meses en instalarse).
  * **¿Cómo darle Alta Disponibilidad a Direct Connect según el presupuesto del enunciado?**
    * **Opción más económica (*Most cost-effective backup*):** Configurar una conexión **AWS Site-to-Site VPN como respaldo (backup)** sobre Internet usando BGP. (Además, si te piden **cifrar el tráfico de Direct Connect**, podés correr una **Site-to-Site VPN por encima de Direct Connect** o usar **MACsec**).
    * **Opción de máxima resiliencia para cargas críticas (sin usar Internet):** Contratar una **segunda conexión Direct Connect en otra ubicación física (otro Direct Connect Location)** con distintos proveedores.

### 3.3 Las 4 Estrategias de Disaster Recovery (DR) y sus Arquitecturas Exactas

```mermaid
flowchart LR
  B[1. Backup & Restore<br/>RTO/RPO: Horas<br/>💲 Más barato] --> P[2. Pilot Light<br/>RTO/RPO: Decenas de min<br/>💲💲 BD activa, Cómputo apagado]
  P --> W[3. Warm Standby<br/>RTO/RPO: Minutos<br/>💲💲💲 Todo prendido a escala mínima]
  W --> M[4. Multi-Site Active-Active<br/>RTO/RPO: Casi cero / Segundos<br/>💲💲💲💲 100% en 2 regiones]
```

| Estrategia | Cómo se diseña exactamente en AWS (`SAA-C03`) |
| :--- | :--- |
| **1. Backup and Restore** | Copiás snapshots de EBS/RDS y objetos S3 a otra Región usando **AWS Backup** o **S3 Cross-Region Replication (CRR)**. En la región de DR no hay nada corriendo. Ante un desastre, desplegás la infraestructura con **CloudFormation** y restaurás los datos. |
| **2. Pilot Light** *(Luz piloto)* | En la región de DR **solo la capa de datos está viva y sincronizada** (ej. una Read Replica Cross-Region de RDS o Aurora Global DB). Los servidores de aplicación (**EC2 / ASG están apagados o con capacidad deseada = 0**). Ante el desastre, iniciás las instancias EC2 desde AMIs precreadas y promovés la BD. |
| **3. Warm Standby** *(Reserva templada)* | En la región de DR corre una **copia completa y funcional de toda la arquitectura (web + app + BD), pero con el tamaño mínimo** (ej. ASG con 1 instancia pequeña que siempre está encendida, pero no recibe tráfico de producción o solo recibe tests). Ante el desastre, Route 53 cambia el tráfico y el ASG escala horizontalmente. |
| **4. Multi-Site / Active-Active** | La aplicación corre a **capacidad completa en 2 o más Regiones al mismo tiempo**, recibiendo tráfico real de usuarios vía **Route 53 (Latency/Weighted)** o **Global Accelerator**, con **DynamoDB Global Tables** o **Aurora Global Database**. |

> **🛠️ AWS Elastic Disaster Recovery (`AWS DRS`):**
> Es el servicio recomendado por AWS para replicar continuamente servidores físicos/virtuales desde *on-premises* (o entre regiones) hacia un área de *staging* de bajo costo en AWS y lanzar las instancias completas en minutos durante un desastre o simulacro (*drill*).

---

## 4. Cazador de Palabras Clave del Dominio 2 (SAA-C03)

| Si el enunciado del examen menciona... | La solución arquitectónica correcta es... |
| :--- | :--- |
| *"Desacoplar componentes para no perder pedidos en picos de tráfico"* | **`Amazon SQS`** entre los dos componentes. |
| *"Mantener el orden exacto de los mensajes y asegurar procesamiento exactamente una vez (sin duplicados)"* | **`Amazon SQS FIFO`** (con `MessageGroupId` y `MessageDeduplicationId`). |
| *"Los mensajes de SQS son procesados múltiples veces por distintos consumidores antes de terminar"* | **Aumentar el `Visibility Timeout`** de la cola SQS. |
| *"Reducir el costo de SQS y las respuestas vacías al consultar la cola"* | Activar **`SQS Long Polling`** (`WaitTimeSeconds` = 1 a 20 s). |
| *"Aislar mensajes de SQS que fallan repetidamente para investigar el error"* | Configurar una **`Dead-Letter Queue (DLQ)`** con una *Redrive Policy*. |
| *"Enviar el mismo mensaje a 3 microservicios distintos al mismo tiempo sin perder datos si uno cae"* | **Patrón Fan-Out: `Amazon SNS Topic` → múltiples colas `Amazon SQS`**. |
| *"Migrar un broker RabbitMQ o ActiveMQ on-premises que usa AMQP/MQTT sin cambiar el código"* | **`Amazon MQ`** (en modo Multi-AZ Active/Standby). |
| *"Capturar datos en tiempo real y guardarlos automáticamente en S3 o Redshift convirtiéndolos a Parquet"* | **`Amazon Data Firehose`** (antes Kinesis Data Firehose). |
| *"Balanceador que requiere IPs estáticas (Elastic IP) por AZ y latencia ultra baja en TCP/UDP"* | **`Network Load Balancer (NLB)`**. |
| *"Usuarios pierden su sesión cuando el Auto Scaling Group termina una instancia EC2"* | Sacar el estado de la instancia y almacenarlo en **`Amazon ElastiCache (Redis)`** o **`Amazon DynamoDB`**. |
| *"El ALB marca una instancia como Unhealthy pero el Auto Scaling Group no la reemplaza"* | Activar **`ELB Health Checks`** en la configuración del Auto Scaling Group. |
| *"Ejecutar un script en la EC2 para guardar logs en S3 justo antes de que el Auto Scaling la termine"* | **`EC2 Auto Scaling Lifecycle Hook`** (`Terminating:Wait`) + EventBridge/SSM. |
| *"Apuntar el dominio raíz (`example.com`, Zone Apex) a un ALB, CloudFront o bucket S3"* | Registro **`Alias` (Tipo A)** en **`Amazon Route 53`** (nunca CNAME en el raíz). |
| *"Servidores on-premises necesitan resolver dominios de una Private Hosted Zone en AWS"* | **`Route 53 Resolver Inbound Endpoint`**. |
| *"Instancias en la VPC necesitan resolver dominios internos de los servidores DNS on-premises"* | **`Route 53 Resolver Outbound Endpoint`** + Forwarding Rule. |
| *"Dos IPs estáticas Anycast globales y failover instantáneo multi-región para tráfico TCP/UDP"* | **`AWS Global Accelerator`**. |
| *"Alta disponibilidad para RDS con failover automático sin cambiar la cadena de conexión"* | **`Amazon RDS Multi-AZ`**. |
| *"Base de datos relacional con recuperación en otra Región con RPO de 1 segundo y RTO < 1 minuto"* | **`Amazon Aurora Global Database`**. |
| *"Respaldo (backup) más económico para una conexión física AWS Direct Connect"* | **`AWS Site-to-Site VPN`** como conexión secundaria sobre Internet. |
| *"Estrategia DR donde la BD se replica en vivo pero las instancias EC2 están apagadas hasta el desastre"* | **`Pilot Light`**. |
| *"Estrategia DR donde toda la pila corre encendida todo el tiempo pero con capacidad reducida"* | **`Warm Standby`**. |
| *"Mantener al menos 2 instancias activas en todo momento en 2 AZs incluso si cae una AZ entera (máximo 6)"* | **Auto Scaling Group con capacidad mínima = `4` (2 en cada AZ) y máxima = `6`**. |
| *"Mover automáticamente la IPv4 privada de una instancia EC2 en subred privada a otra instancia si falla"* | **Crear una `ENI secundaria` (*Secondary Elastic Network Interface*) y moverla a la instancia de respaldo** (la ENI primaria nunca se puede desacoplar). |
| *"Evitar que los datos del volumen raíz de EBS se borren cuando termina una instancia EC2"* | **Establecer el atributo `DeleteOnTermination` en `False`**. |
| *"Una base de datos RDS se queda sin espacio en disco; solucionarlo sin downtime y con mínimo esfuerzo"* | **Habilitar `RDS Storage Auto Scaling`**. |
| *"Desplegar una nueva versión de API en API Gateway gradualmente monitoreando errores"* | **Despliegue `Canary` en `Amazon API Gateway`**. |
| *"Exponer una función Lambda mediante un endpoint HTTPS directo para recibir un webhook externo"* | **`AWS Lambda Function URL`**. |
| *"Dar prioridad a miembros Premium sobre Gratuitos al procesar tareas asíncronas en SQS"* | **Dos colas `Amazon SQS` separadas (`Premium` y `Free`); las EC2 consultan primero la cola Premium**. |
| *"Recibir archivos por SFTP en S3 y borrarlos automáticamente a los 45 días"* | **`AWS Transfer Family (SFTP)` + `S3 Lifecycle Rule` (Expiración)**. |
| *"Almacenamiento híbrido por SMB con caché local de baja latencia y archivado a Glacier"* | **`AWS Storage Gateway — S3 File Gateway`** (o **`Volume Gateway en modo Cached`** si pide volúmenes de bloque iSCSI con caché local). |
| *"Una función Lambda conectada a una VPC falla al escalar porque no puede crear ENIs"* | **La subred de la VPC tiene un rango CIDR muy chico y se quedó sin direcciones IP libres**. |
| *"Esperar en CloudFormation a que las aplicaciones dentro de la EC2 terminen de instalarse"* | **Atributo `CreationPolicy` en la plantilla + script `cfn-signal`**. |
| *"Conectar varias VPCs de distintas cuentas a una sola conexión Direct Connect"* | **`Direct Connect Gateway` asociado a los Virtual Private Gateways (`VGW`)**. |
