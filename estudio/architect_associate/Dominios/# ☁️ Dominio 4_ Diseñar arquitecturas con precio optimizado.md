# ☁️ Dominio 4: Diseñar arquitecturas con precio optimizado (20%)

**Examen:** AWS Certified Solutions Architect – Associate (`SAA-C03`)  
**Peso oficial en el examen:** **20%**.

En **`SAA-C03`**, al menos 15 a 20 preguntas terminan con la frase ***"¿Cuál de estas soluciones es la MÁS rentable (MOST cost-effective)?"***. Dos opciones del múltiple choice van a funcionar técnicamente, pero una va a costar una fracción de la otra (o te va a ahorrar costos ocultos de transferencia de datos, NAT Gateway o aprovisionamiento ocioso). Acá tenés todas las reglas para acertarlas siempre.

---

## 1. Optimización de Costos en Almacenamiento (S3, EBS, EFS y Ciclo de Vida)

### 1.1 Selección de la Clase de Almacenamiento de Amazon S3 según el Escenario
Cuando el enunciado pide reducir costos en S3, buscá **3 datos clave**: **1) ¿Cada cuánto se accede?**, **2) ¿En cuánto tiempo hay que recuperarlo (milisegundos vs. minutos vs. horas)?**, y **3) ¿Se puede volver a crear si se pierde una AZ?**:

| Escenario de Examen en `SAA-C03` | Clase de S3 Más Rentable | Duración Mínima / Detalles Clave |
| :--- | :--- | :--- |
| Datos de acceso frecuente (o que se guardan por **menos de 30 días** y luego se borran). | **`S3 Standard`** | Sin duración mínima y sin cargo por GB recuperado. |
| **Patrón de acceso desconocido, cambiante o impredecible**, y se requiere acceso en milisegundos **sin cargos por recuperación (*no retrieval fees*)**. | **`S3 Intelligent-Tiering`** | Mueve objetos automáticamente entre capas Frequent, Infrequent (30 d) y Archive Instant (90 d) cobrando una mínima tarifa de monitoreo por objeto (0 por objetos < 128 KB). |
| Datos de acceso **poco frecuente** (ej. 1 vez por mes), pero cuando se piden deben estar disponibles en **milisegundos**, y **NO se pueden perder** si cae una AZ. | **`S3 Standard-IA`** *(Infrequent Access)* | Mínimo **30 días**, mínimo **128 KB** por objeto. Cobra tarifa por GB recuperado. |
| Datos de acceso **poco frecuente** que necesitan **milisegundos**, pero son **reproducibles** (ej. **miniaturas de imágenes que se pueden regenerar** o copias secundarias de un backup que ya está en otra región). | **`S3 One Zone-IA`** | **20% más barato** que Standard-IA porque guarda los datos en **1 sola AZ** (se pierden si se destruye esa AZ). Mínimo **30 días**. |
| Archivos históricos (ej. imágenes médicas o estados de cuenta) que se consultan **1 vez por trimestre**, pero exigen recuperación en **milisegundos**. | **`S3 Glacier Instant Retrieval`** | Hasta 68% más barato que Standard-IA, con el mismo tiempo de respuesta en milisegundos. Mínimo **90 días**. |
| Archivos de backup o cumplimiento donde podés esperar de **minutos a horas** al restaurar (*Expedited*: 1–5 min; *Standard*: 3–5 h; *Bulk*: 5–12 h, gratis). | **`S3 Glacier Flexible Retrieval`** | Mínimo **90 días**. |
| Archivo normativo a largo plazo (**7 a 10 años**) que casi nunca se toca y donde se tolera esperar **12 a 48 horas** para restaurar. | **`S3 Glacier Deep Archive`** | **La clase más barata de todo S3**. Mínimo **180 días** (*Standard retrieval*: 12 h; *Bulk*: 48 h). |

#### 🛠️ Herramientas de S3 para Optimizar Costos:
* **S3 Lifecycle Rules (Reglas de ciclo de vida):**
  * Automatizan **Transiciones** (ej. pasar a `Standard-IA` a los 30 días y a `Glacier Deep Archive` a los 90 días) y **Expiraciones** (borrar objetos después de 365 días, borrar versiones antiguas no actuales o **borrar *Incomplete Multipart Uploads* después de 7 días** para no pagar por partes huérfanas de subidas fallidas).
* **S3 Storage Lens:**
  * Panel de analítica a nivel de toda la **AWS Organization** que detecta buckets con *Multipart Uploads* incompletos, buckets sin reglas de Lifecycle o datos fríos para optimizar costos.
* **S3 Storage Class Analysis:**
  * Analiza los patrones de acceso de un bucket durante 30+ días para **recomendarte exactamente a qué edad pasar los objetos de `S3 Standard` a `Standard-IA`** en tu regla de Lifecycle.
* **S3 Requester Pays (El solicitante paga):**
  * Si compartís grandes conjuntos de datos (ej. datos científicos o meteorológicos) con otras cuentas de AWS y querés **no pagar vos el costo de transferencia saliente ni de las solicitudes GET**, activás **Requester Pays** en el bucket: quien descarga el archivo paga la transferencia y el request (los usuarios deben estar autenticados en AWS; no permite acceso anónimo).

### 1.2 Optimización de Costos en Amazon EBS y Amazon EFS
* **En Amazon EBS:**
  * **Actualizar de `gp2` a `gp3`:** `gp3` tiene un costo base por GB **20% menor** que `gp2`, incluye **3.000 IOPS y 125 MB/s gratis** sin importar qué tan chico sea el disco, y permite comprar más IOPS sin tener que comprar más GB de almacenamiento.
  * **Eliminar volúmenes EBS huérfanos (*Unattached EBS volumes*):** Cuando terminás una instancia EC2, el volumen raíz se borra por defecto (si `DeleteOnTermination = true`), pero los volúmenes adicionales quedan sueltos cobrando todos los meses. Usá **AWS Compute Optimizer / Trusted Advisor** o **Amazon Data Lifecycle Manager (`DLM`)** para automatizar la creación y el **borrado de snapshots antiguos** según su antigüedad.
  * **EBS Snapshot Archive:** Si debés conservar un snapshot de EBS por meses/años y rara vez lo restaurás, moverlo a **EBS Snapshot Archive** ahorra hasta un **75%** (mínimo 90 días; tarda de 24 a 72 h en restaurarse).
* **En Amazon EFS:**
  * **EFS Lifecycle Management:** Activá la política de ciclo de vida (ej. *After 30 days since last access*) para mover automáticamente los archivos que no se leen a **`EFS Standard-IA`** (ahorra hasta un **92%** en almacenamiento).
  * **EFS One Zone / One Zone-IA:** Si es un entorno de **desarrollo, pruebas o datos que se pueden recrear fácilmente** y no necesitás resiliencia Multi-AZ, elegí **`EFS One Zone`** para ahorrar un **47% adicional** respecto a EFS Standard.

---

## 2. Optimización de Costos en Cómputo (EC2, Fargate, Lambda)

### 2.1 Árbol de Decisión de Modelos de Compra en EC2 (`SAA-C03`)

```mermaid
flowchart TB
  START{¿Cómo es la carga de trabajo?}
  START -->|Estable y predecible 24/7<br/>por 1 o 3 años| RI_SP{¿Necesitás flexibilidad para cambiar<br/>Región, Familia, SO o pasar a Fargate/Lambda?}
  RI_SP -->|SÍ: máxima flexibilidad| CSP[Compute Savings Plans<br/>Hasta 66% de descuento]
  RI_SP -->|NO: misma familia y región en EC2| EC2SP[EC2 Instance Savings Plans / Standard RI<br/>Hasta 72% de descuento]
  START -->|Con picos variables o tolerante a<br/>interrupciones - Batch, CI/CD, Big Data| SPOT[Spot Instances<br/>Hasta 90% de descuento]
  START -->|Corta duración, única vez o<br/>impredecible que NO puede interrumpirse| OD[On-Demand Instances]
  START -->|Licencias BYOL atadas a núcleos<br/>o sockets físicos - Windows/SQL/Oracle| DH[Dedicated Hosts]
```

* **Patrón ganador para cargas con "Base constante + Picos" (¡Cae en casi todos los simulacros!):**
  * **Escenario:** Una aplicación requiere una capacidad base mínima constante de 10 instancias las 24 horas del día todo el año, pero tiene picos impredecibles durante el día que requieren hasta 30 instancias adicionales.
  * **Solución MÁS rentable:** Cubrir las **10 instancias de carga base con `Reserved Instances` o `Savings Plans` (1 o 3 años)** y escalar las **instancias adicionales de los picos con `On-Demand`** (o con una mezcla de **`Spot Instances` + `On-Demand`** en el Auto Scaling Group si las instancias web son *stateless*).
* **Spot Instances vs. Spot Fleet:**
  * **Nunca uses Spot Instances para bases de datos ni para nodos maestros** que no pueden interrumpirse con el aviso de **2 minutos**.
  * En **Amazon EMR** (Hadoop/Spark):
    * **Master Node (1 nodo):** `On-Demand` o `Reserved` (si muere, cae el clúster).
    * **Core Nodes (guardan datos HDFS):** `On-Demand` o `Reserved`.
    * **Task Nodes (solo hacen cómputo, no guardan datos):** **100% `Spot Instances`** (máximo ahorro sin riesgo de perder datos).
* **Procesadores `AWS Graviton` (ARM64 — familias con letra `g`, ej. `m7g`, `c7g`, `r7g`, `t4g`):**
  * Ofrecen hasta un **40% de mejor relación precio-rendimiento** que las instancias x86 equivalentes. Funcionan en **EC2, RDS, Aurora, ElastiCache, OpenSearch, EMR y AWS Lambda** (arquitectura `arm64`).

### 2.2 Cuándo pasar de `EC2` a `AWS Lambda` o `AWS Fargate` para ahorrar dinero
* **El costo oculto de tener EC2 ociosas:**
  * Si tenés una API interna, un proceso nocturno de 10 minutos o un sitio de bajo tráfico que recibe 500 visitas por día corriendo en 2 instancias EC2 con un ALB, estás pagando **las 730 horas del mes** aunque el servidor esté al 1% de CPU el 99% del tiempo.
  * **Re-arquitectura más económica (*Most cost-effective*):** Pasar a **Serverless**: **`Amazon API Gateway` (preferentemente *HTTP API*, que cuesta un 70% menos que *REST API*) + `AWS Lambda` + `Amazon DynamoDB On-Demand`**. Si nadie llama a la API a la madrugada, **el costo de cómputo es USD 0**.
* **AWS Batch con Spot Instances vs. Lambda para trabajos pesados:**
  * Si tenés un trabajo de procesamiento nocturno en contenedores Docker que tarda **2 horas** (supera el límite de 15 min de Lambda), la opción más económica y sin servidores que mantener encendidos es **`AWS Batch` configurado con entornos de cómputo `EC2 Spot` o `Fargate Spot`** (levanta las instancias cuando llega el trabajo, procesa con hasta 90% de descuento y apaga todo automáticamente al terminar).

---

## 3. Optimización de Costos en Bases de Datos

### 3.1 DynamoDB: `On-Demand Capacity` vs. `Provisioned Capacity` + Clases de Tabla

| Modo / Característica | Cuándo es la opción MÁS económica en `SAA-C03` |
| :--- | :--- |
| **DynamoDB On-Demand** *(Pago por lectura/escritura real)* | • **Cargas nuevas, impredecibles, con picos bruscos (*spiky*)** o aplicaciones con **poco tráfico o tráfico esporádico** (ej. períodos largos de inactividad).<br/>• No pagás capacidad ociosa ni tenés que adivinar RCU/WCU. |
| **DynamoDB Provisioned Capacity + Auto Scaling (+ Reserved Capacity)** | • **Cargas predecibles, constantes o con rampa gradual** cuyo tráfico se conoce de antemano.<br/>• Si el tráfico es alto y constante todo el año, podés comprar **DynamoDB Reserved Capacity** (1 o 3 años) para ahorrar hasta un **77%**. |
| **DynamoDB Standard-IA** *(Infrequent Access Table Class)* | • Cuando el **costo de almacenamiento (GB)** de la tabla supera ampliamente el costo de lecturas/escrituras (ej. tablas con terabytes de **historiales de pedidos antiguos, logs o registros que rara vez se consultan** pero no querés sacar de DynamoDB). Reduce el precio por GB almacenado en un **60%**. |
| **DynamoDB Time to Live (`TTL`)** | • Permite definir un atributo de timestamp para que DynamoDB **borre automáticamente los ítems vencidos (ej. sesiones expiradas o datos de más de 30 días) de forma 100% GRATUITA y sin consumir WCUs (capacidad de escritura)**. *(¡Además podés capturar el evento de borrado en DynamoDB Streams y enviarlo con Lambda/Firehose a S3 Glacier para archivo histórico!).* |

### 3.2 Optimización de Costos en RDS y Aurora
* **Detener instancias RDS de Desarrollo/Test:** Podés detener (`Stop`) una instancia RDS hasta por **7 días** cuando los desarrolladores no trabajan (fines de semana/noches) para pagar solo el almacenamiento y no la instancia.
* **Migrar licencias comerciales caras (Oracle / SQL Server) a Open Source:** Usar **AWS Schema Conversion Tool (`AWS SCT`) + `AWS DMS`** para migrar de Oracle/SQL Server a **Amazon Aurora PostgreSQL/MySQL** (o usar **Babelfish for Aurora PostgreSQL** para ejecutar código T-SQL de SQL Server casi sin cambios ni pagar licencias de Microsoft).
* **Aurora I/O-Optimized:** Si en tu clúster de Amazon Aurora el gasto en operaciones de **I/O (lecturas/escrituras de disco) supera el 25% del costo total de la base de datos**, cambiar la configuración del clúster a **`Aurora I/O-Optimized`** elimina por completo el cobro por operación de I/O (a cambio de un pequeño incremento en el precio de la instancia y almacenamiento).

---

## 4. Optimización de Costos en Redes y Transferencia de Datos (¡Las Trampas Favoritas!)

> **💡 En `SAA-C03`, la mitad de las preguntas de "Reducir costos de red" se resuelven eliminando cargos de `NAT Gateway` o de `Data Transfer Out`.**

### 4.1 Los 4 Trucos de Costos de Red que tenés que saber de memoria:

```mermaid
flowchart LR
  subgraph CARO[❌ Arquitectura Cara]
    EC2A[EC2 en Subred Privada] -->|Tráfico hacia S3 o DynamoDB| NATA[NAT Gateway<br/>💲 Cobra USD 0.045/h + USD 0.045 por GB]
    NATA --> IGWA[Internet Gateway] --> S3A[(Amazon S3 / DynamoDB)]
  end
  subgraph BARATO[✅ Arquitectura Optimizada en Costos]
    EC2B[EC2 en Subred Privada] -->|Tráfico privado directo| GW[VPC Gateway Endpoint<br/>🎉 100% GRATIS por hora y por GB]
    GW --> S3B[(Amazon S3 / DynamoDB)]
  end
```

1. **Reemplazar el paso por `NAT Gateway` con un `VPC Gateway Endpoint` (¡Cae SIEMPRE!):**
   * **El problema:** Instancias EC2 o contenedores en subredes privadas suben y descargan terabytes de datos desde **Amazon S3** o **Amazon DynamoDB** en la misma Región, y la factura de AWS muestra un gasto altísimo en **NAT Gateway Data Processing**.
   * **La solución más económica:** Crear un **`VPC Gateway Endpoint`** para S3 o DynamoDB y asociarlo a la Route Table privada. Es **100% GRATIS** (no cobra por hora ni por GB procesado).
2. **Reducir el costo de `Data Transfer Out` hacia Internet con `Amazon CloudFront`:**
   * Sacar archivos repetidos directamente desde EC2 o S3 hacia usuarios en Internet es más caro y sobrecarga el origen.
   * Poner **Amazon CloudFront** adelante **no cobra por la transferencia de datos entre S3/ALB (origen en AWS) y CloudFront**, reduce drásticamente las peticiones `GET` a S3 y ofrece tarifas de salida y descuentos comprometidos (*CloudFront Security Savings Bundle*) más económicos.
3. **Evitar tráfico entre Zonas de Disponibilidad (`Cross-AZ Data Transfer`):**
   * El tráfico entre dos instancias EC2 en la **misma AZ** usando sus **direcciones IP privadas** es **GRATIS**.
   * El tráfico entre dos instancias en **distintas AZs** (o en la misma AZ pero usando sus IPs públicas/elásticas) **SE COBRA por GB en ambas direcciones**.
   * *Tip de examen:* Si tenés un clúster de procesamiento intensivo de datos donde el tráfico de red interno es enorme y no requiere Multi-AZ, ubicar los nodos en la **misma AZ** (usando sus IPs privadas) elimina el costo de transferencia entre zonas.
4. **Instancias EC2 en subredes públicas que no necesitan IP fija vs. cargos de IPv4:**
   * Si instancias con IP pública solo necesitan salir a S3/DynamoDB, o si podés usar **IPv6** (a través de un **Egress-Only Internet Gateway**, que es **gratis** y funciona como un NAT pero solo para tráfico IPv6), ahorrás costos de direcciones IPv4 públicas y de NAT Gateway.

---

## 5. Herramientas de Visibilidad y Gobernanza de Costos

| Herramienta | Cuándo es la respuesta correcta en `SAA-C03` |
| :--- | :--- |
| **AWS Compute Optimizer** | Usa **Machine Learning** sobre métricas de CloudWatch para detectar recursos **sobredimensionados (*over-provisioned*)** y recomendar el **tamaño exacto (*rightsizing*)** de **instancias EC2, Auto Scaling Groups, volúmenes EBS, funciones Lambda y tareas ECS en Fargate**. |
| **AWS Cost Explorer** | Visualizar gastos de los últimos 12 meses, proyectar los próximos 12 meses y obtener **recomendaciones automáticas de compra de `Savings Plans` y `Reserved Instances`** basadas en tu consumo real. |
| **AWS Budgets (+ Budget Actions)** | Definir un presupuesto mensual (de costo, uso o cobertura de RI/SP), recibir alertas cuando el gasto **real o proyectado (*forecasted*)** supere el 80%, y opcionalmente ejecutar una **Budget Action automática** (aplicar una política IAM/SCP para impedir lanzar más recursos o detener instancias EC2/RDS de desarrollo). |
| **AWS Cost Anomaly Detection** | Detectar **picos de gasto inusuales o inesperados** automáticamente con Machine Learning (sin tener que adivinar un umbral fijo en dólares) y recibir la causa raíz por email/SNS. |
| **AWS Cost and Usage Report (`CUR`) + `Amazon Athena` + `Amazon QuickSight`** | **La arquitectura estándar de examen para análisis granular de facturación:** El reporte `CUR` vuelca el detalle por hora/recurso/etiqueta en un bucket **Amazon S3** (en formato **Apache Parquet**), lo consultás con SQL serverless mediante **Amazon Athena** y armás dashboards ejecutivos en **Amazon QuickSight**. |

---

## 6. Cazador de Palabras Clave del Dominio 4 (SAA-C03)

| Si el enunciado del examen menciona... | La solución arquitectónica MÁS rentable es... |
| :--- | :--- |
| *"Reducir los altos costos de procesamiento de datos del NAT Gateway cuando las EC2 privadas acceden a S3 o DynamoDB"* | Crear un **`VPC Gateway Endpoint`** para S3 / DynamoDB (100% gratis). |
| *"Datos en S3 con patrones de acceso desconocidos o cambiantes, acceso en milisegundos y sin cargos de recuperación"* | **`S3 Intelligent-Tiering`**. |
| *"Guardar miniaturas o datos secundarios en S3 que se acceden poco pero se pueden recrear si se pierden"* | **`S3 One Zone-IA`**. |
| *"Imágenes médicas o documentos en S3 que se consultan 2 veces al año pero deben abrirse en milisegundos"* | **`S3 Glacier Instant Retrieval`**. |
| *"Archivar datos de cumplimiento en S3 por 7 años al menor costo posible (recuperación en 12 horas)"* | **`S3 Glacier Deep Archive`**. |
| *"Reducir costos de EBS gp2 y poder escalar IOPS sin aumentar el tamaño del volumen"* | Migrar los volúmenes a **`EBS gp3`**. |
| *"Compartir un dataset gigante en S3 con otras cuentas de AWS haciendo que quien descarga pague la transferencia"* | Activar **`S3 Requester Pays`** en el bucket. |
| *"Carga con capacidad base constante 24/7 + picos variables durante el día"* | **`Savings Plans / Reserved Instances`** para la base + **`On-Demand` / `Spot Instances`** en Auto Scaling para los picos. |
| *"Descuento de cómputo a 1 o 3 años que siga aplicando aunque cambiemos de EC2 a AWS Fargate o Lambda y cambiemos de Región"* | **`Compute Savings Plans`**. |
| *"Procesamiento por lotes (Batch), renderizado o nodos de tarea (Task Nodes) en EMR tolerantes a interrupciones al menor costo"* | **`EC2 Spot Instances`** (hasta 90% de ahorro). |
| *"Eliminar por completo los ítems caducados de una tabla DynamoDB sin gastar capacidad de escritura (WCUs)"* | Activar **`DynamoDB Time to Live (TTL)`** (gratis). |
| *"Tabla DynamoDB con tráfico impredecible, esporádico o con largos períodos sin actividad"* | **`DynamoDB On-Demand Capacity Mode`**. |
| *"Un clúster de Amazon Aurora tiene cargos de I/O que superan el 25% de la factura de la base de datos"* | Cambiar el clúster a **`Amazon Aurora I/O-Optimized`**. |
| *"Recomendar automáticamente el tamaño óptimo (rightsizing) de EC2, EBS, Lambda y ECS Fargate con ML"* | **`AWS Compute Optimizer`**. |
| *"Analizar el reporte de costos más detallado de AWS con consultas SQL serverless y crear tableros visuales"* | **`AWS Cost and Usage Report (CUR)` en S3 (Parquet) + `Amazon Athena` + `Amazon QuickSight`**. |
| *"Detener automáticamente el lanzamiento de nuevos recursos en una cuenta de pruebas si supera los USD 500 en el mes"* | **`AWS Budgets`** con **`AWS Budget Actions`** (aplicando una SCP o IAM Policy restrictiva). |
| *"Lanzar una tarea en ECS Fargate solo cuando se sube un archivo a S3 sin mantener funciones ni servidores intermedios"* | **Regla de `Amazon EventBridge` que detecta `PUT` en S3 y dispara directamente la tarea en el clúster `Amazon ECS`**. |
| *"Validar o consultar archivos CSV/JSON exportados en S3 usando SQL estándar al menor costo"* | **`Amazon Athena`** (y convertir a **Apache Parquet** para escanear menos datos y pagar menos). |
| *"Recuperar archivos de S3 Glacier Flexible Retrieval en 1 a 5 minutos de forma garantizada en auditorías"* | **`Expedited Retrieval` + comprar `Provisioned Capacity`**. |
| *"Migrar una base de datos heterogénea comercial (Oracle/SQL Server) a Aurora sin tiempo de inactividad"* | **`AWS Schema Conversion Tool (AWS SCT)` + `AWS DMS` (Full Load + CDC)**. |
| *"Ahorrar costos en bases de datos RDS de desarrollo y pruebas que no requieren alta disponibilidad"* | **Desactivar `Multi-AZ` en los entornos de desarrollo/pruebas** (y detener las instancias fuera del horario laboral). |
| *"Recuperar programáticamente los datos históricos de costos de uso con el menor esfuerzo"* | **Usar la `AWS Cost Explorer API` con paginación**. |
