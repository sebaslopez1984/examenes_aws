# Chuleta de Repaso — AWS Solutions Architect Associate (SAA-C03)

> **Base ganada:** Cloud Practitioner (`CLF-C02`) aprobado el 19/11/2026.  
> **Enfoque en `SAA-C03`:** Ya no preguntan *"¿qué es X servicio?"*, sino **cómo conectar 2 o 3 servicios en un escenario real** eligiendo la opción con **menor sobrecarga operativa (`LEAST operational overhead`)**, **más rentable (`MOST cost-effective`)**, **más segura (`MOST secure`)** o **más resiliente (`HIGHLY available`)**.  
> **Prioridad:** estudiar por **contrastes (A vs B)** y por **palabras gatillo** (actualizado con los patrones reales de los Exámenes 1 al 6).

### Índice rápido por bloques
- **[0. Escudo contra palabras trampa: las comparativas que deciden en 5 segundos](#0-escudo-contra-palabras-trampa-las-comparativas-que-deciden-en-5-segundos)**
- **[1. Dominio 1 — Diseñar arquitecturas seguras (30%)](#1-dominio-1--diseñar-arquitecturas-seguras-30)**
- **[2. Dominio 2 — Diseñar arquitecturas resilientes (26%)](#2-dominio-2--diseñar-arquitecturas-resilientes-26)**
- **[3. Dominio 3 — Diseñar arquitecturas de alto rendimiento (24%)](#3-dominio-3--diseñar-arquitecturas-de-alto-rendimiento-24)**
- **[4. Dominio 4 — Diseñar arquitecturas con precio optimizado (20%)](#4-dominio-4--diseñar-arquitecturas-con-precio-optimizado-20)**
- **[5. Migración, Analítica, Contenedores y CloudFormation (Casos de los Exámenes 1 al 6)](#5-migración-analítica-contenedores-y-cloudformation-casos-de-los-exámenes-1-al-6)**
- **[6. Cazador Maestro de Palabras Clave (`SAA-C03`)](#6-cazador-maestro-de-palabras-clave-saa-c03)**

---

## 0. Escudo contra palabras trampa: las comparativas que deciden en 5 segundos

En `SAA-C03`, normalmente descartás 2 opciones rápido y te quedás dudando entre **dos servicios parecidos**. Usá esta tabla para desempatar al instante:

| Par que te hace dudar | Preguntate esto para elegir en 2 segundos |
| :--- | :--- |
| **`VPC Gateway Endpoint` vs `VPC Interface Endpoint (PrivateLink)`** | ¿El destino es **`Amazon S3`** o **`Amazon DynamoDB`** (desde la VPC)? → **Gateway Endpoint** (gratis, va en la Route Table).<br>¿Es **cualquier otro servicio** (`Kinesis`, `SQS`, `SNS`, `KMS`, `Secrets Manager`, `Rekognition`, `SSM`) o un servicio propio en otra VPC? → **Interface Endpoint / PrivateLink** (usa ENI + Security Group). |
| **`VPC Gateway Endpoint` vs `NAT Gateway`** | ¿Las EC2 privadas necesitan llegar a **`S3` / `DynamoDB` sin salir a Internet** (o ahorrando costos de NAT)? → **Gateway Endpoint**.<br>¿Las EC2 privadas necesitan **salir a Internet** (bajar parches de SO, llamar APIs públicas externas)? → **NAT Gateway** (en una **subred pública**, 1 por AZ). |
| **`NAT Gateway` vs `Egress-Only Internet Gateway`** | ¿Es tráfico **`IPv4`** saliente desde subred privada? → **NAT Gateway**.<br>¿Es tráfico **`IPv6`** saliente desde subred privada (impidiendo conexiones entrantes)? → **Egress-Only Internet Gateway** (gratis). |
| **`Amazon EFS` vs `FSx for Windows` vs `FSx for Lustre` vs `FSx for NetApp ONTAP`** | ¿Instancias **Linux / contenedores / Lambda** compartiendo archivos (**NFS / POSIX**)? → **Amazon EFS**.<br>¿Entorno **Windows (SMB / NTFS)** integrado con **Active Directory** (SharePoint, SQL, CAD)? → **FSx for Windows File Server**.<br>¿**HPC / Machine Learning** de altísima velocidad integrado con un bucket **S3**? → **FSx for Lustre**.<br>¿Multi-protocolo (**NFS + SMB**) o almacenamiento en bloque compartido Multi-AZ vía **iSCSI** en Windows/Linux? → **FSx for NetApp ONTAP**. |
| **`S3 Object Lock: Compliance` vs `Governance` vs `Legal Hold`** | ¿**Nadie (ni siquiera el usuario Root)** puede borrar ni achicar el período por X años? → **Modo Cumplimiento (*Compliance Mode*)**.<br>¿Los usuarios normales no pueden borrarlo, pero un admin con permiso especial sí? → **Modo Gobierno (*Governance Mode*)**.<br>¿Retención **indefinida** (sin fecha de vencimiento) hasta que termine una auditoría/juicio? → **Legal Hold**. *(Todos exigen **S3 Versioning** activo).* |
| **`CloudFront Signed URL / S3 Presigned URL` vs `CloudFront Signed Cookies`** | ¿Dar acceso temporal a **1 archivo individual** (o evitar *hotlinking* de descargas directas en S3)? → **Presigned URL / Signed URL**.<br>¿Dar acceso a **múltiples archivos privados** a suscriptores pagos **sin cambiar las URLs** actuales? → **CloudFront Signed Cookies**. |
| **`SSE-S3` vs `SSE-KMS` vs `SSE-C` vs `Client-Side Encryption`** | ¿Cifrado simple por defecto sin sobrecarga? → **`SSE-S3` (`AES-256`)**.<br>¿Auditar el uso de la clave en CloudTrail, rotación o permisos cross-account? → **`SSE-KMS`** (+ **S3 Bucket Keys** para bajar costos de KMS).<br>¿El cliente manda su clave en cada request y S3 cifra, pero AWS no guarda la clave? → **`SSE-C`**.<br>¿El archivo debe cifrarse **ANTES de salir del entorno local** con claves guardadas 100% fuera de AWS? → **Cifrado del lado del cliente (*Client-Side Encryption*)**. |
| **`AWS KMS` vs `KMS Custom Key Store` vs `AWS CloudHSM`** | ¿Servicio administrado e integrado con todo AWS? → **AWS KMS**.<br>¿Hardware HSM dedicado (`FIPS 140-2 Nivel 3`) bajo control exclusivo del cliente sin intervención de AWS? → **AWS CloudHSM**.<br>¿Integración nativa con KMS pero guardando el material de clave en tu propio clúster CloudHSM y auditando fuera de CloudTrail? → **KMS Custom Key Store (con CloudHSM)**. |
| **`SQS` vs `SNS` vs `SNS + SQS (Fan-out)`** | ¿Desacoplar 1 productor y 1 grupo de consumidores (cola *pull*)? → **`Amazon SQS`**.<br>¿Enviar una misma notificación (ej. evento de S3) a **múltiples equipos/servicios a la vez** sin perder mensajes? → **Patrón Fan-out: `SNS Topic` + múltiples colas `SQS` suscritas**. |
| **`Kinesis Data Streams` vs `Amazon Data Firehose`** | ¿Procesamiento en **tiempo real** (ej. anonimizar PII con Lambda **antes** de guardar en DynamoDB) o múltiples consumidores leyendo en paralelo? → **Kinesis Data Streams**.<br>¿Ingesta *near real-time* totalmente administrada para volcar directo en **S3, Redshift, OpenSearch o Splunk**? → **Amazon Data Firehose**. |
| **`ALB` vs `NLB` vs `Global Accelerator`** | ¿HTTP/HTTPS, enrutamiento por ruta/host, integración con **AWS WAF** o múltiples certificados SSL con **SNI**? → **Application Load Balancer (`ALB`)**.<br>¿TCP/UDP de ultra baja latencia o clientes que piden **IPs estáticas (Elastic IP) por AZ** para su firewall? → **Network Load Balancer (`NLB`)**.<br>¿2 IPs Anycast globales fijas y failover multi-región instantáneo por la red interna de AWS (sin cachear)? → **AWS Global Accelerator**. |
| **`RDS Multi-AZ` vs `RDS Read Replicas` vs `Aurora Global Database`** | ¿**Alta disponibilidad** dentro de la misma Región con replicación **síncrona** y failover automático? → **RDS Multi-AZ**.<br>¿**Escalar lecturas** con replicación **asíncrona**? → **Read Replicas**.<br>¿Base relacional **Multi-Región** con **RPO de 1 segundo y RTO < 1 minuto**? → **Aurora Global Database**. |
| **`ElastiCache Redis` vs `ElastiCache Memcached` vs `DynamoDB DAX`** | ¿Caché en memoria con **Alta Disponibilidad (Multi-AZ), failover, persistencia, Rankings (*Leaderboards*) o autenticación (`Redis AUTH`)**? → **ElastiCache for Redis**.<br>¿Caché simple multi-hilo sin alta disponibilidad ni replicación? → **ElastiCache for Memcached**.<br>¿Acelerar lecturas de **DynamoDB** a microsegundos sin cambiar código? → **DAX**. |
| **`AWS Application Migration Service (MGN)` vs `AWS DMS` vs `AWS DataSync` vs `AWS Transfer Family`** | ¿Migrar **servidores / máquinas virtuales (Linux/Windows)** en modo *lift-and-shift* con replicación continua y mínimo downtime? → **AWS MGN**.<br>¿Migrar **bases de datos** (ej. Oracle/MySQL a RDS/Aurora) sin casi tiempo de inactividad? → **AWS DMS**.<br>¿Transferir/sincronizar **archivos o objetos** masivos desde NAS on-premises a S3/EFS/FSx? → **AWS DataSync**.<br>¿Recibir archivos de proveedores externos por protocolo **`SFTP / FTPS / FTP`** directo en S3 o EFS? → **AWS Transfer Family**. |
| **`CloudWatch Default` vs `CloudWatch Agent` vs `RDS Enhanced Monitoring`** | ¿CPU, red y lecturas de disco básicas de EC2? → **CloudWatch predeterminado**.<br>¿**Utilización de Memoria RAM, espacio en disco (`disk usage / swap`)** o logs internos del SO en EC2 (Linux/Windows)? → **Instalar el `CloudWatch Agent` unificado**.<br>¿Consumo de **CPU y memoria desglosado por cada proceso o hilo (*process/thread*) del SO dentro de una instancia RDS**? → **Habilitar `RDS Enhanced Monitoring`**. |

---

## 1. Dominio 1 — Diseñar arquitecturas seguras (30%)

### 1.1 IAM, Políticas JSON, Organizaciones y Acceso Multi-Cuenta
- **Regla de evaluación de políticas IAM:**
  1. Un **`Deny` explícito gana SIEMPRE** por encima de cualquier `Allow`.
  2. Si no hay `Allow` explícito, se aplica **Deny implícito** (por ej., si una política de S3 tiene `Allow` para `s3:PutObject` y `s3:GetObject`, pero no menciona `s3:ListBucket`, el sistema **no puede listar** los objetos del bucket).
  3. **Principio de mínimo privilegio en JSON:** Evitá comodines (`"Action": "*"` o `"dynamodb:Put*"`, o `"Resource": ".../table/*"`). Especificá exactamente las acciones requeridas (ej. `dynamodb:PutItem`, `GetItem`, `UpdateItem`, `DeleteItem`) y el **ARN exacto de la tabla** (`arn:aws:dynamodb:region:account:table/nombreTabla`).
- **Seguridad del Usuario Raíz (`Root User`):**
  - Nunca se puede eliminar el usuario raíz ni meterlo en un grupo IAM.
  - Buenas prácticas obligatorias: **habilitar MFA**, **usar una contraseña fuerte** y **eliminar/bloquear sus claves de acceso (Access Keys)**.
- **Política de contraseñas de IAM y Auditoría:**
  - Para verificar y evaluar **automáticamente** si la política de contraseñas de IAM de la cuenta cumple con la norma de la empresa (ej. longitud mínima de 12 caracteres), usás una regla administrada de **`AWS Config` (`iam-password-policy`)** (no CloudTrail ni scripts manuales).
- **Gobernanza Multi-Cuenta (`Organizations`, `SCPs`, `Control Tower`, `RAM`):**
  - **AWS Organizations + SCPs (*Service Control Policies*):** Forma más eficiente de **restringir permisos máximos en todas las cuentas** (ej. negar el lanzamiento de instancias EC2 grandes o restringir regiones).
  - **AWS Control Tower:** Crea una **Landing Zone** automatizada para aprovisionar nuevas cuentas con configuraciones de red y seguridad preaprobadas (*Guardrails* preventivos con SCPs y detectivos con AWS Config).
  - **AWS Resource Access Manager (`AWS RAM`):** Comparte recursos entre cuentas de una AWS Organization **sin duplicarlos**: **`Transit Gateways`**, **subredes**, **`Route 53 Resolver Rules`** y configuraciones de **`AWS License Manager`**.
- **Federación de Identidades y Active Directory:**
  - **Credenciales en Active Directory local para entrar a la Consola/CLI sin crear usuarios IAM:**
    - Con **AD Connector** + **IAM Roles**: proxy que redirige la autenticación al AD local.
    - Con **Federación SAML 2.0 usando Microsoft AD FS (Active Directory Federation Services)** + **IAM Roles**.
  - **Unir instancias Windows o FSx for Windows a un dominio AD en AWS con relación de confianza (*Trust*) al AD local:** **`AWS Managed Microsoft AD`**.
  - **Autenticación en Base de Datos RDS (`IAM DB Authentication`):** Permite que instancias EC2 (mediante su *Instance Profile*) se conecten a **RDS MySQL o PostgreSQL** usando un **token de autenticación temporal (válido por 15 minutos)** generado con Signature v4, sin guardar contraseñas en la app.

### 1.2 Seguridad en S3, CloudFront, EKS y Redis
- **Protección contra borrado o sobrescritura accidental en S3:**
  - Habilitar **`S3 Versioning` + `MFA Delete`** (exige código MFA para borrar versiones o suspender el versionado).
- **Almacenamiento inmutable WORM en S3 (`S3 Object Lock`):**
  - Requiere **S3 Versioning** activado obligatoriamente.
  - **Compliance Mode + Período de retención (ej. 7 años):** Ni siquiera el **usuario Root** puede borrar o modificar el objeto hasta que venza el plazo.
  - **Legal Hold:** Bloqueo indefinido hasta que se levante manualmente.
- **Restringir un bucket S3 a una VPC específica (en entornos con muchos equipos):**
  - Configurar un **`Amazon S3 Access Point`** restringido a esa VPC (o usar un **VPC Gateway Endpoint** con política de bucket `aws:SourceVpce`/`aws:SourceVpc`).
- **Prevención de *Hotlinking* y Acceso Privado a Archivos:**
  - Si otros sitios enlazan directamente a archivos de tu bucket S3 consumiendo tu ancho de banda: **deshabilitar el acceso público al bucket S3 y generar `S3 Presigned URLs` con tiempo de expiración**.
  - Si distribuís con **CloudFront** y querés que solo **miembros/suscriptores pagos** accedan a **múltiples archivos privados sin cambiar las URLs actuales**: usar **`CloudFront Signed Cookies`** (enviando encabezados `Set-Cookie`).
  - Para asegurar que un bucket S3 solo sea leído por CloudFront: **`Origin Access Control (OAC)`** (o *Origin Access Identity - OAI*) + Bucket Policy.
- **Cifrado de Secretos en Kubernetes (`Amazon EKS`):**
  - Para cifrar secretos y credenciales dentro del almacén clave-valor **`etcd`** de un clúster de Amazon EKS: **habilitar el cifrado de secretos en `etcd` utilizando una clave de `AWS KMS`** en el clúster EKS.
- **Autenticación en `Amazon ElastiCache for Redis`:**
  - La autenticación **no** viene activada por defecto. Para exigir contraseña antes de ejecutar comandos Redis (como `MULTI EXEC`), debés crear el clúster con **`Redis AUTH` (`--auth-token`) y cifrado en tránsito (`--transit-encryption-enabled`)** habilitados.

### 1.3 Seguridad de Red, Certificados SSL/TLS y Detección de Amenazas
- **AWS WAF vs. AWS Shield Advanced vs. AWS Firewall Manager:**
  - **Ataques DDoS de capa de red/transporte (SYN floods, reflexión UDP) + acceso al equipo DRT 24/7 + protección de costos por escalado:** **`AWS Shield Advanced`**.
  - **Solicitudes HTTP/HTTPS ilegítimas desde IPs que cambian constantemente (flood/fuerza bruta):** Crear una **regla basada en tasas (*Rate-Based Rule*) en `AWS WAF`** asociada al **ALB** (bloquea temporalmente cualquier IP que supere X solicitudes en 5 minutos).
  - **Ataques de Inyección SQL (`SQLi`) o `XSS` en múltiples cuentas detrás de ALBs:** Configurar un *Managed Rule Group* de SQLi en **`AWS WAF`**, asociarlo al ALB e integrarlo con **`AWS Firewall Manager`** para aplicar las reglas en todas las cuentas de la organización.
- **AWS Certificate Manager (`ACM`) y Múltiples Dominios con `SNI`:**
  - **Certificado SSL público con la menor sobrecarga operativa para un ALB:** Generar un certificado público gratuito en **`ACM`** y asociarlo al listener HTTPS del ALB (renovación automática).
  - **API Gateway Regional (ej. en `us-east-2`) con dominio personalizado (`api.empresa.com`):** Solicitar el certificado público de **`ACM` en la MISMA región (`us-east-2`)**, crear el *Custom Domain Name* en el API Gateway Regional y crear un **registro `Alias` en Route 53** apuntando al dominio del API Gateway. *(¡Recordá: solo para **CloudFront** o API Gateway Edge-Optimized el certificado de ACM va en `us-east-1`!).*
  - **Un solo ALB atendiendo decenas de dominios distintos (`explore-paris.com`, `discover-tokyo.com`) sin reprovisionar certificados cada vez que se suma un dominio:** Cargar los certificados individuales en el mismo listener HTTPS del **ALB**; el ALB usa **`Server Name Indication (SNI)`** para elegir automáticamente el certificado correcto sin cobrar IPs dedicadas. *(Un certificado Wildcard `*.dominio.com` solo sirve para subdominios del mismo dominio, no para dominios distintos).*
- **Auditoría de Tráfico de Red y Detección Inteligente:**
  - **Registrar IP de origen, puerto de destino y protocolo del tráfico que fluye hacia un ELB:** Crear un **`VPC Flow Log` para cada interfaz de red (`ENI`) vinculada al ELB**.
  - **Detectar compromiso de instancias EC2 y buckets S3 con Machine Learning:** **`Amazon GuardDuty`**.
  - **Descubrir datos personales (`PII`) en buckets S3 y recibir alertas de violaciones de privacidad del bucket:** **`Amazon Macie`** (genera *Policy Findings* y *Sensitive Data Findings*).
  - **Descargar informes de cumplimiento de AWS (`SOC`, `PCI-DSS`, `ISO`, acuerdos `BAA` de HIPAA):** **`AWS Artifact`**.

---

## 2. Dominio 2 — Diseñar arquitecturas resilientes (26%)

### 2.1 Alta Disponibilidad en VPC, EC2, Auto Scaling y ENIs
- **Diseño Multi-AZ de una aplicación de varias capas:**
  - Nivel web/app: **Auto Scaling Group (`ASG`) en múltiples AZs detrás de un `Application Load Balancer (ALB)`**.
  - Nivel base de datos: **Subredes privadas en al menos 2 AZs con `Amazon RDS Multi-AZ`**.
- **Cálculo de Capacidad Mínima en un Auto Scaling Group para Tolerancia a Fallos (¡Trampa matemática!):**
  - *Escenario (Examen 1 #38):* "Se necesitan **al menos 2 instancias EC2 activas en todo momento** para procesar pagos normales y hasta 6 en pico, usando 2 AZs, garantizando que siga habiendo al menos 2 instancias incluso si cae una AZ entera".
  - *Solución:* Establecer la **capacidad mínima del ASG en `4`** (2 instancias en `AZ-A` y 2 en `AZ-B`) y la máxima en `6`. Si ponés capacidad mínima = 2 (1 en cada AZ) y cae una AZ, te quedás con 1 sola instancia y violás el mínimo requerido.
- **Conservar el volumen raíz de EBS cuando termina una instancia EC2:**
  - Por defecto, el volumen raíz tiene `DeleteOnTermination = True`. Para que los datos del volumen raíz **no se borren** al terminar la instancia: **establecer el atributo `DeleteOnTermination` en `False`**.
- **Conmutación por error rápida de red entre instancias en subred privada (`ENI Secundaria`):**
  - La interfaz de red principal (`Primary ENI / eth0`) **nunca se puede desacoplar** de su instancia EC2.
  - Si un dashboard interno apunta a una IPv4 privada y necesitás mover esa IP a otra instancia si la principal falla: **crear una `ENI secundaria` (*Secondary Elastic Network Interface*)**, adjuntarla a la instancia primaria y, ante un fallo, **mover la ENI secundaria a la instancia de respaldo**.
- **NAT Gateway Altamente Disponible y Rentable:**
  - Crear **1 `NAT Gateway` en la subred pública de CADA Zona de Disponibilidad** y configurar la tabla de rutas de cada **subred privada** para salir por el NAT Gateway de su misma AZ. *(Poner 2 o 3 NAT Gateways en la misma AZ es derrochar plata).*

### 2.2 Desacoplamiento, Eventos y Despliegues sin Interrupción
- **Notificar a múltiples equipos ante un evento en S3 (`Fan-Out`):**
  - S3 no puede enviar el mismo evento a dos colas SQS con la misma regla de prefijo. Solución: **S3 publica en un `Amazon SNS Topic`**, y **dos colas de `Amazon SQS` se suscriben al tópico SNS** (SNS hace *push* a las colas; SQS nunca hace *polling* a SNS).
- **Exponer una función AWS Lambda como Webhook HTTPS simple (sin API Gateway):**
  - Si solo necesitás un endpoint HTTPS directo para que una plataforma externa dispare una función Lambda mediante un `POST` con el **menor esfuerzo operativo**: configurar una **`AWS Lambda Function URL`**.
- **Despliegue gradual de una nueva versión en `Amazon API Gateway`:**
  - Usar una **estrategia de despliegue `Canary` en API Gateway**: envía un pequeño porcentaje del tráfico a la nueva versión, permite monitorear errores/métricas en CloudWatch y luego aumentar gradualmente el tráfico sin duplicar la API.
- **Proteger el backend de una API (`API Gateway` + `Lambda`) ante picos masivos de tráfico:**
  - Habilitar **límites de `Throttling` y almacenamiento en caché (`Caching`) de resultados en `Amazon API Gateway`**.

### 2.3 Bases de Datos Resilientes, Almacenamiento Híbrido y DR
- **RDS Storage Auto Scaling:**
  - Si una base de datos RDS en producción se está quedando sin espacio en disco y piden solucionarlo con el **menor esfuerzo operativo y sin afectar el rendimiento**: **habilitar `RDS Storage Auto Scaling`** en la configuración de la instancia.
- **Failover de DNS a un Sitio Estático en S3 / CloudFront:**
  - Configurar **`Amazon Route 53` con política de enrutamiento `Failover`** apuntando al sitio principal como primario (con Health Check) y a un **bucket de `Amazon S3` con Static Website Hosting (o `CloudFront`)** como secundario.
- **Copia de Seguridad de Instancias EC2 hacia otra Región para DR:**
  - 1) **Crear `AMIs` de las instancias EC2 y copiarlas a la segunda Región (`Copy AMI`)**, y 2) **Lanzar las instancias en la segunda Región a partir de esas AMIs**.
- **Almacenamiento Híbrido con Caché Local y Archivado (`AWS Storage Gateway`):**
  - Para respaldar documentos corporativos desde *on-premises* por protocolo **`SMB` o `NFS`**, manteniendo una **caché local de baja latencia** para los archivos recientes y moviendo los antiguos a **S3 Glacier** con políticas de ciclo de vida: implementar **`AWS Storage Gateway — S3 File Gateway`**. *(El Tape Gateway es para cintas virtuales de backup y no ofrece caché local de archivos individuales).*

---

## 3. Dominio 3 — Diseñar arquitecturas de alto rendimiento (24%)

### 3.1 Red y Transferencia de Alta Velocidad
- **Escalar el ancho de banda de múltiples túneles `AWS Site-to-Site VPN` más allá de 1.25 Gbps:**
  - Un solo túnel IPsec VPN soporta hasta **1.25 Gbps**.
  - Para sumar el ancho de banda de varios túneles VPN en paralelo y simplificar la conexión a múltiples VPCs: **asociar las VPCs a un `AWS Transit Gateway` con `Equal Cost Multipath Routing (ECMR / ECMP)` habilitado y adjuntar túneles VPN adicionales**.
- **Subida rápida de cientos de GB desde distintos países a un bucket S3 lejano:**
  - Habilitar **`S3 Transfer Acceleration`** en el bucket de destino y subir los archivos usando **`S3 Multipart Upload`**.

### 3.2 Cómputo, Escalado y Contenedores de Alto Rendimiento
- **Escalado de `Auto Scaling Group` según el escenario:**
  - *"La aplicación anda lenta todos los días laborales a las 9:00 AM al arrancar la jornada, especialmente cuando el grupo tiene instancias de distintos tipos/tamaños"*: **`Scheduled Scaling` (Escalado programado)** para lanzar las instancias antes de las 9:00 AM. *(Nota: Predictive Scaling funciona mejor en grupos homogéneos).*
  - *"Ajustar automáticamente la cantidad de instancias en tiempo real ante demanda variable sin sobreaprovisionar"*: **`Target Tracking Scaling` (Escalado de seguimiento de objetivos)**.
- **Manejar picos de tráfico en segundos con baja latencia:**
  - **Tráfico esporádico con picos en segundos hacia una API:** **`Amazon API Gateway` + `AWS Lambda`** (escala en segundos, mucho más rápido que lanzar instancias EC2 o tareas ECS).
  - **Si además exige eliminar los tiempos de arranque en frío (*Cold Starts*) y mantener latencia baja constante durante picos:** **`Amazon API Gateway` + `AWS Lambda con Concurrencia Provisionada (Provisioned Concurrency)`**.
- **Ejecutar software de simulación pesado o trabajos por lotes en paralelo con la menor sobrecarga operativa:**
  - **`AWS Batch`** (gestiona automáticamente la cola de trabajos y el aprovisionamiento/escalado de las instancias de cómputo).

### 3.3 Bases de Datos, Caché y Almacenamiento de Alto Rendimiento
- **Base de datos en EC2 con alto I/O constante y baja latencia:**
  - Volumen **`Amazon EBS Provisioned IOPS SSD (`io1` / `io2`)`**.
- **Evitar *Hot Partitions* y *Throttling* en `Amazon DynamoDB`:**
  - Elegir una **Partition Key con atributos de ALTA cardinalidad** (gran cantidad de valores únicos distintos por ítem, como `UserID`), para distribuir uniformemente las solicitudes entre todas las particiones.
- **Base de datos NoSQL global con esquema flexible y respuesta en milisegundos para millones de usuarios:**
  - **`Amazon DynamoDB con Global Tables (replicación global)`**.
- **Escalar réplicas de lectura en `Amazon Aurora` de forma rentable ante picos de lectura:**
  - Habilitar **`Amazon Aurora Auto Scaling`** para que agregue y quite réplicas de lectura automáticamente según la demanda.

---

## 4. Dominio 4 — Diseñar arquitecturas con precio optimizado (20%)

### 4.1 Optimización de Costos en Eventos, Procesamiento y Cómputo
- **Lanzar una tarea en `AWS Fargate / ECS` únicamente cuando se sube un video a `Amazon S3` (sin pagar servidores ni funciones intermedias):**
  - Configurar una **regla de `Amazon EventBridge` (CloudWatch Events)** que detecte operaciones `PUT` en S3 y establezca como **destino directo el clúster de `Amazon ECS`** para ejecutar la tarea de Fargate. *(No hace falta meter una función Lambda en el medio solo para llamar a ECS).*
- **Instancias `EC2 Spot` — Cuándo son la respuesta ganadora:**
  - **Entrenamiento de modelos de Machine Learning** que tarda horas pero soporta *checkpointing* (puede reanudarse desde donde se detuvo si se interrumpe).
  - **Transcodificación de video o procesamiento de colas** donde, si una instancia se interrumpe, otra instancia toma el trabajo de la cola, para bajar un pico de acumulación temporal al menor costo (hasta **90% de ahorro**).

### 4.2 Optimización de Costos en Almacenamiento y Consultas
- **Clases de `Amazon S3` y Ciclo de Vida (`Lifecycle Policies`):**
  - **Recuperación estándar en 3–5 horas + opción de recuperación acelerada (*Expedited*) en 1–5 minutos después de 60 días:** **`S3 Glacier Flexible Retrieval`**. *(¡Ojo: `S3 Glacier Deep Archive` tarda 12 horas y **NO** tiene recuperación acelerada en minutos!).*
  - **Mover archivos de más de 2 años a almacenamiento de bajo costo:** `S3 Lifecycle Policy` hacia **`S3 Standard-IA`** o **`S3 Glacier`**. *(Trampa: `EFS Lifecycle Management` solo tiene reglas de hasta 365 días, no de "2 años").*
  - **Eliminar archivos recibidos por SFTP automáticamente a los 45 días:** **`AWS Transfer Family (SFTP)` + `Amazon S3` con regla de ciclo de vida (`Expiration` a los 45 días)**.
- **Validar o analizar archivos CSV/JSON en S3 con SQL estándar al menor costo:**
  - **`Amazon Athena`** (serverless, pagás solo por los datos escaneados en cada consulta SQL, sin levantar RDS ni Redshift).
  - **Truco para acelerar Athena y bajar drásticamente el costo por consulta:** Transformar los archivos JSON/CSV al **formato columnar `Apache Parquet`** (Athena lee solo las columnas necesarias en vez del archivo entero).

---

## 5. Migración, Analítica, Contenedores y CloudFormation (Casos de los Exámenes 1 al 6)

| Escenario de Examen | Solución Exacta |
| :--- | :--- |
| **Anonimizar datos médicos con `PII` en tiempo real ANTES de que se guarden en una base NoSQL (`DynamoDB`)** | Ingerir con **`Amazon Kinesis Data Streams`** → procesar y anonimizar en tránsito con una función **`AWS Lambda`** → guardar en **`Amazon DynamoDB`**. *(Trampa: si guardás primero en S3 o en DynamoDB y usás Triggers/Streams después, la PII ya tocó el disco sin anonimizar).* |
| **Consolidar y gobernar un Data Lake en S3 que abarca múltiples cuentas de AWS sin copiar datos** | **`AWS Lake Formation`**. Para otorgar permisos entre cuentas al equipo de marketing con el menor esfuerzo operativo: usar **control de acceso basado en etiquetas (`LF-TBAC` — *Lake Formation Tag-Based Access Control*)** y asegurar el permiso IAM `lakeformation:GetDataAccess`. |
| **Visualizar datos de un Data Lake (`S3` + `RDS PostgreSQL`) y dar acceso completo a gerentes y limitado al resto** | Crear análisis y publicar paneles (*dashboards*) en **`Amazon QuickSight`** y compartirlos con los **usuarios y grupos de QuickSight** apropiados *(¡Ojo con la trampa: en QuickSight compartís paneles con usuarios/grupos de QuickSight, no directamente con "roles IAM"!).* |
| **Migrar una app `.NET` en Windows y una base de datos `Oracle` on-premises a AWS con alta disponibilidad y mínimos cambios** | 1) Rehostear la app `.NET` en un entorno **Multi-AZ de `AWS Elastic Beanstalk`**, y 2) Migrar la base Oracle a **`Amazon RDS for Oracle Multi-AZ` usando `AWS DMS`**. |
| **Escalar automáticamente los nodos de trabajo de un clúster de `Amazon EKS` según la demanda de los pods** | Usar **`Kubernetes Metrics Server` + `Kubernetes Cluster Autoscaler`** (o *Karpenter*), junto con *Horizontal Pod Autoscaler (HPA)*. |
| **Esperar a que las aplicaciones dentro de una instancia EC2 terminen de instalarse antes de que `CloudFormation` marque la pila como creada** | Configurar un atributo **`CreationPolicy`** en el recurso de la instancia dentro de la plantilla de CloudFormation y enviar la señal de éxito desde la instancia con el script **`cfn-signal`**. *(No confundir con `DependsOn`, que solo espera a que el recurso exista pero no sabe si el software interno terminó de instalarse, ni con `UpdatePolicy` que es para actualizaciones).* |
| **Analizar grabaciones telefónicas en varios idiomas, traducirlas al inglés y sacar el sentimiento sin mantener modelos ML** | **`Amazon Transcribe`** (voz a texto) → **`Amazon Translate`** (traducción al inglés) → **`Amazon Comprehend`** (análisis de sentimiento). |
| **Extraer texto de informes médicos en PDF e identificar entidades clínicas (medicamentos, dosis, diagnósticos)** | **`Amazon Textract`** (extrae texto/tablas de PDFs) + **`Amazon Comprehend Medical`**. |
| **Detectar contenido inapropiado/explícito en videos guardados en S3 sin que el tráfico salga a Internet** | **`Amazon Rekognition Video`** + **`VPC Interface Endpoint`** para Rekognition. |
| **Crear un chatbot conversacional con intenciones (*intents*) e integrarlo con backend serverless** | **`Amazon Lex`** + **`AWS Lambda`**. |
| **Gestionar campañas de marketing bidireccional por SMS/Email/Push y enviar eventos a streaming** | **`Amazon Pinpoint`** + **`Amazon Kinesis`**. |
| **Construir una API GraphQL que consolide múltiples fuentes de datos o ejecute varios pasos en secuencia** | **`AWS AppSync`** (usando **Pipeline Resolvers** cuando hay que ejecutar múltiples operaciones en secuencia). |
| **Personalizar contenido en CloudFront según el dispositivo (`User-Agent`) o comprimir archivos al vuelo en el borde** | **`Lambda@Edge`** (o *CloudFront Functions*) en los comportamientos de **`Amazon CloudFront`**. *(Si CloudFront no cachea y pasa todo al origen, revisar si `Cache-Control` tiene `max-age=0`).* |
| **Migrar una base de datos heterogénea (ej. Oracle a Aurora PostgreSQL) sin tiempo de inactividad** | 1) **`AWS Schema Conversion Tool (AWS SCT)`** para convertir el esquema y código procedimental, y 2) **`AWS DMS`** con tarea de **Carga Completa + CDC (*Change Data Capture*)**. |
| **Permitir que clientes o equipos desplieguen pilas preaprobadas de CloudFormation sin darles permisos abiertos** | Crear portafolios en **`AWS Service Catalog`**. |
| **Dar prioridad a miembros Premium sobre miembros Gratuitos al procesar trabajos con `Amazon SQS`** | Crear **dos colas SQS separadas** (`Premium` y `Free`) y configurar las EC2 para **consultar primero la cola Premium**. |
| **Obligar a que todo objeto subido a S3 venga cifrado y que el dueño del bucket sea dueño de objetos subidos por otras cuentas** | En la **S3 Bucket Policy**: denegar `s3:PutObject` si falta el header **`x-amz-server-side-encryption`**, y exigir el ACL **`bucket-owner-full-control`**. |
| **Establecer conexiones SSL/TLS cifradas desde una aplicación en EC2 hacia una instancia `Amazon RDS`** | Descargar el **certificado raíz (CA) de Amazon RDS**, importarlo en las instancias EC2 y configurar la conexión SSL. |
| **Detalles finos de `EC2`, `Placement Groups`, `Hibernación` y `Metadata` que caen en los exámenes** | • **Stop/Start de EC2:** cambia de host físico, **pierde todo lo de `Instance Store`** y cambia su IP pública (si no es Elastic IP).<br>• **EC2 Hibernation:** guarda la **RAM en el volumen raíz EBS cifrado**; mientras está en estado `Stopping` sigue generando costos.<br>• **Cluster Placement Group con error de capacidad (*Capacity Error*):** **detener (`Stop`) todas las instancias del grupo y volver a iniciarlas (`Start`)**.<br>• **Metadatos de la instancia (`IMDS`):** `curl http://169.254.169.254/latest/meta-data/`.<br>• **Límite de instancias On-Demand:** se mide en **cantidad total de `vCPUs` por región** (se pide aumento en *Service Quotas*). |
| **Detalles finos de `VPC`, `Lambda en VPC`, `Direct Connect` y `Storage Gateway`** | • **Lambda en VPC falla al escalar:** la subred de la VPC **se quedó sin direcciones IP libres**.<br>• **Subred sin IPs libres:** no se puede agrandar el CIDR de una subred existente; hay que **crear una nueva subred con un CIDR más grande**.<br>• **Resolución DNS en VPC / Peering:** habilitar **`enableDnsSupport`** y **`enableDnsHostnames`** en la VPC.<br>• **Direct Connect para múltiples VPCs en varias cuentas:** usar **`Direct Connect Gateway`**.<br>• **Storage Gateway Volume Gateway:** **`Cached Mode`** guarda los datos en S3 y deja solo lo reciente en caché local; **`Stored Mode`** guarda todo localmente y hace snapshots a S3.<br>• **S3 Glacier en 1–5 min garantizados:** usar **`Expedited Retrieval`** + comprar **`Provisioned Capacity`**. |

---

## 6. Cazador Maestro de Palabras Clave (`SAA-C03`)

| Frase gatillo en el enunciado | Respuesta ganadora |
| :--- | :--- |
| *"Recursos compartidos de archivos Windows (SMB), Active Directory, archivos CAD o SharePoint"* | **`Amazon FSx for Windows File Server`** |
| *"Sistema de archivos POSIX compartido para un CMS en múltiples instancias EC2 Linux"* | **`Amazon EFS`** |
| *"Almacenamiento en bloque de baja latencia Multi-AZ para Windows accedido por protocolo iSCSI"* | **`Amazon FSx for NetApp ONTAP`** |
| *"Escalar el rendimiento de múltiples túneles Site-to-Site VPN más allá de 1.25 Gbps"* | **`AWS Transit Gateway` con `ECMR (Equal Cost Multipath Routing)` habilitado** |
| *"Acceder a S3 y Kinesis desde una EC2 privada sin pasar por Internet público"* | **`VPC Endpoints`** (Gateway Endpoint para S3 + Interface Endpoint para Kinesis) |
| *"Evitar hotlinking a archivos en S3 desde sitios externos"* | **Bloquear acceso público en S3 + `S3 Presigned URLs`** |
| *"Acceso solo para miembros a múltiples archivos en CloudFront sin cambiar las URLs"* | **`CloudFront Signed Cookies`** |
| *"Restringir acceso a un bucket S3 únicamente a solicitudes de una VPC específica"* | **`Amazon S3 Access Point`** configurado para esa VPC |
| *"Nadie, ni siquiera el usuario Root, puede borrar objetos en S3 durante 7 años"* | **`S3 Object Lock` en `Compliance Mode` con período de retención de 7 años** |
| *"Proteger objetos en S3 contra borrado accidental por parte de ingenieros DevOps"* | **`S3 Versioning` + `MFA Delete`** |
| *"Claves de cifrado almacenadas completamente fuera de AWS y archivos cifrados antes de subir a S3"* | **Cifrado del lado del cliente (`Client-Side Encryption`) con clave local** |
| *"Control total del material de clave en CloudHSM pero integrado con AWS KMS y auditable fuera de CloudTrail"* | **`AWS KMS Custom Key Store` respaldado por `AWS CloudHSM`** |
| *"Cifrar secretos dentro del almacén `etcd` de Amazon EKS"* | **Habilitar cifrado de secretos en `etcd` con una clave de `AWS KMS`** |
| *"Exigir contraseña antes de ejecutar comandos en ElastiCache for Redis"* | **`Redis AUTH` (`--auth-token`) + `--transit-encryption-enabled`** |
| *"Autenticar instancias EC2 contra RDS MySQL/PostgreSQL usando un token temporal sin contraseñas"* | **`IAM DB Authentication`** |
| *"Bloquear solicitudes HTTP ilegítimas desde IPs que cambian constantemente detrás de un ALB"* | **Regla basada en tasas (`Rate-Based Rule`) en `AWS WAF`** |
| *"Prevenir ataques de SQL Injection en ALBs a través de múltiples cuentas de AWS"* | **`AWS WAF` (Managed Rule Group SQLi) + `AWS Firewall Manager`** |
| *"Mitigar ataques DDoS (SYN floods, reflexión UDP) con soporte del equipo DRT"* | **`AWS Shield Advanced`** |
| *"Varios dominios distintos con HTTPS en un mismo ALB sin reprovisionar certificados"* | **Vincular múltiples certificados al listener del ALB usando `SNI`** |
| *"Recopilar métricas de memoria RAM y espacio en disco en instancias EC2"* | **Instalar el `CloudWatch Agent` unificado** |
| *"Ver consumo de CPU y memoria por cada proceso o hilo dentro de una instancia RDS"* | **Habilitar `RDS Enhanced Monitoring`** |
| *"Quedarse sin espacio en disco en RDS y resolverlo con el menor esfuerzo operativo"* | **Habilitar `RDS Storage Auto Scaling`** |
| *"Base de datos relacional Multi-Región con RPO de 1 segundo y RTO < 1 minuto"* | **`Amazon Aurora Global Database`** |
| *"Compartir Transit Gateways, Route 53 Resolver Rules o License Manager entre cuentas"* | **`AWS Resource Access Manager (AWS RAM)` + `AWS Organizations`** |
| *"Mover una IPv4 privada automáticamente a otra instancia EC2 si falla la primaria"* | **Crear y mover una `ENI secundaria` (*Secondary Elastic Network Interface*)** |
| *"Conservar los datos del volumen raíz EBS si la instancia EC2 se termina"* | **Establecer `DeleteOnTermination` en `False`** |
| *"Esperar en CloudFormation a que termine de instalarse el software en EC2 antes de seguir"* | **Atributo `CreationPolicy` + script `cfn-signal`** |
| *"Exponer una función Lambda mediante un endpoint HTTPS simple para recibir un webhook"* | **`AWS Lambda Function URL`** |
| *"Evitar arranques en frío (Cold Starts) en funciones Lambda durante picos de tráfico"* | **`AWS Lambda con Concurrencia Provisionada (Provisioned Concurrency)`** |
| *"Distribuir uniformemente la carga en DynamoDB y evitar Hot Partitions"* | **Elegir una `Partition Key` con atributos de ALTA cardinalidad** |
| *"Acelerar consultas de Amazon Athena sobre archivos JSON en S3 y reducir costos"* | **Convertir los archivos al formato columnar `Apache Parquet`** |
| *"Dar prioridad a usuarios Premium sobre Gratuitos en el procesamiento asíncrono"* | **Dos colas `Amazon SQS` separadas (el worker consulta primero la cola Premium)** |
| *"Error de capacidad al agregar instancias a un Cluster Placement Group"* | **Detener (`Stop`) todas las instancias del grupo y volver a iniciarlas (`Start`)** |
| *"Conectar varias VPCs de distintas cuentas a una misma línea física Direct Connect"* | **`Direct Connect Gateway` asociado a los Virtual Private Gateways (VGW)** |
| *"Exigir que todos los objetos subidos a S3 estén cifrados y pertenezcan al dueño del bucket"* | **S3 Bucket Policy exigiendo `x-amz-server-side-encryption` y `bucket-owner-full-control`** |
| *"Recuperar datos de S3 Glacier en 1 a 5 minutos de forma garantizada ante auditorías"* | **`Expedited Retrieval` + comprar `Provisioned Capacity`** |
| *"Ultra baja latencia para dispositivos móviles sobre redes 5G de telecomunicaciones"* | **`AWS Wavelength Zones`** |
| *"Escritorios virtuales en la nube para empleados remotos con su Active Directory local"* | **`Amazon WorkSpaces` + `AWS Directory Service` + `VPN`** |
