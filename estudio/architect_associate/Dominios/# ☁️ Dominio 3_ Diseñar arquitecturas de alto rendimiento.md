# ☁️ Dominio 3: Diseñar arquitecturas de alto rendimiento (24%)

**Examen:** AWS Certified Solutions Architect – Associate (`SAA-C03`)  
**Peso oficial en el examen:** **24%**.

En **`SAA-C03`**, este dominio evalúa cómo elegir el **almacenamiento más veloz** (IOPS, throughput, sistemas de archivos compartidos SMB/NFS/HPC), cómo **acelerar bases de datos** cuando sufren cuellos de botella (Read Replicas, ElastiCache, DAX, RDS Proxy), cómo optimizar **redes de alto rendimiento** (Placement Groups, ENA/EFA, CloudFront, S3 Transfer Acceleration) y cómo escalar cargas **Serverless y Contenedores**.

---

## 1. Soluciones de Almacenamiento de Alto Rendimiento

### 1.1 Optimización de Rendimiento en Amazon S3
* **S3 Multipart Upload (Subida multiparte):**
  * Divide un archivo grande en partes independientes que se suben **en paralelo** para maximizar el ancho de banda y, si una parte falla, solo se reintenta esa parte.
  * **Regla de examen:** Recomendado para archivos de **más de 100 MB** y **OBLIGATORIO para archivos de más de 5 GB** (el tamaño máximo de un objeto en S3 es **5 TB**).
* **S3 Transfer Acceleration (`S3TA`):**
  * Acelera subidas y descargas desde lugares geográficos lejanos al bucket: el usuario sube el archivo a la **Edge Location de CloudFront** más cercana y de ahí viaja por la **red troncal privada de AWS** hasta el bucket S3. *(Se combina perfecto con Multipart Upload).*
* **S3 Byte-Range Fetches (Lecturas por rango de bytes):**
  * Usa cabeceras HTTP `Range` para **descargar en paralelo distintas partes de un archivo grande** o **leer solo los primeros bytes (ej. el encabezado de un archivo de 50 GB)** sin bajar el objeto entero.
* **Escalado de peticiones en S3 (Prefijos):**
  * S3 soporta automáticamente **3.500 `PUT/COPY/POST/DELETE`** y **5.500 `GET/HEAD` por segundo por cada prefijo (carpeta)** dentro de un bucket, sin límite de prefijos (por ej., con 10 prefijos llegás a 55.000 lecturas/seg).
* **Notificaciones de eventos de S3 (`S3 Event Notifications` vs. `Amazon EventBridge`):**
  * **S3 Event Notifications nativo:** envía eventos de subida/borrado directamente a **SNS, SQS o Lambda** (normalmente en segundos).
  * **S3 con Amazon EventBridge:** activás un interruptor en el bucket y todos los eventos van a EventBridge. Elegilo cuando necesites **filtrado avanzado por JSON** (tamaño del objeto, metadatos, prefijos complejos), **enviar el evento a más de 18 servicios destino** (Step Functions, Kinesis, ECS) o **archivar y reproducir (*Replay*) eventos**.

### 1.2 Amazon EBS (Elastic Block Store): Tipos de Volumen, RAID y Multi-Attach

| Tipo de Volumen EBS | Familia | Rendimiento Máximo | Caso de Uso Clave en `SAA-C03` |
| :--- | :--- | :--- | :--- |
| **`gp3` / `gp2`** | SSD Propósito General | Hasta **16.000 IOPS** y **1.000 MB/s** (`gp3`) | Volúmenes de arranque (*boot*), entornos dev/test y bases de datos medianas.<br/>**Ventaja estrella de `gp3` sobre `gp2`:** en `gp3` podés **escalar IOPS y Throughput de forma independiente sin tener que agrandar el tamaño en GB del disco** (y encima es hasta un 20% más barato). |
| **`io1` / `io2` / `io2 Block Express`** | SSD IOPS Aprovisionadas (*Provisioned IOPS*) | Hasta **64.000 IOPS** (`io1/io2` en Nitro) y hasta **256.000 IOPS** (`io2 Block Express`) | **Bases de datos críticas con cargas intensivas de I/O** que exigen **más de 16.000 IOPS**, latencia de sub-milisegundo o alta durabilidad (`99,999%` en `io2`). |
| **`st1`** | HDD Optimizado para Throughput | Hasta **500 MB/s** y 500 IOPS | **Big Data, Data Warehouses, Kafka, procesamiento de logs secuenciales** de gran volumen. *(¡No puede ser volumen de arranque!).* |
| **`sc1`** | HDD en Frío (*Cold HDD*) | Hasta **250 MB/s** y 250 IOPS | Almacenamiento de bloques de **menor costo** para datos a los que se accede rara vez. *(¡No puede ser volumen de arranque!).* |

* **EBS Multi-Attach:**
  * Por defecto, un volumen EBS solo se conecta a **1 instancia EC2**.
  * Con **EBS Multi-Attach** (disponible **SOLO en `io1` e `io2`**), podés adjuntar el **mismo volumen EBS a hasta 16 instancias EC2 basadas en Nitro dentro de la MISMA Zona de Disponibilidad (AZ)**.
  * **⚠️ Requisito clave de examen:** Las aplicaciones deben usar un sistema de archivos preparado para clúster (*cluster-aware file system*, como GFS2 o OCFS2), no `ext4` ni `XFS` común, para no corromper los datos al escribir a la vez. (Si no usan un sistema cluster-aware y querés compartir archivos entre varias AZs, la respuesta es **Amazon EFS**).
* **EC2 Instance Store vs. EBS:**
  * Si el enunciado pide **el máximo rendimiento de I/O posible (millones de IOPS)** para **datos temporales, caché local, buffers o scratch data** que se pueden perder o recalcular si la instancia se detiene → **`EC2 Instance Store`** (discos NVMe conectados físicamente al host).
* **RAID 0 vs. RAID 1 en EBS:**
  * **RAID 0:** combina 2 o más discos EBS para **sumar sus IOPS y su throughput** (máxima velocidad, pero **sin tolerancia a fallos**: si falla 1 disco se pierde todo).
  * **RAID 1:** espeja 2 discos (duplica escrituras, no aumenta velocidad). En general en AWS se prefiere usar `gp3`/`io2` con snapshots o servicios Multi-AZ en lugar de RAID 1.

### 1.3 Sistemas de Archivos Compartidos: `Amazon EFS` vs. `Amazon FSx` (¡Comparativa Letal!)
Esta es una de las preguntas más repetidas de todo el examen `SAA-C03`:

| Servicio | Protocolo | Cuándo es la respuesta correcta en `SAA-C03` |
| :--- | :--- | :--- |
| **Amazon EFS** *(Elastic File System)* | **NFS** (v4) — **Solo Linux** *(no Windows)* | Compartir archivos entre **cientos de instancias EC2 Linux, contenedores ECS/EKS o funciones AWS Lambda** a través de **múltiples AZs**. Escala sola. Modos:<br/>• **Rendimiento:** *General Purpose* (baja latencia: web, CMS) vs. *Max I/O* (mayor paralelismo para Big Data, a cambio de latencia apenas mayor).<br/>• **Throughput:** *Bursting* (escala con el tamaño), *Provisioned* (fijás MB/s altos aunque tengas pocos GB) o *Elastic* (escala solo en cargas impredecibles). |
| **Amazon FSx for Windows File Server** | **SMB** y **NTFS** | **Servidores Windows** que necesitan carpetas compartidas nativas, integración con **Active Directory (AD)**, listas de control de acceso (ACLs), cuotas de usuario y replicación **Multi-AZ con DFS**. (También accesible desde Linux vía SMB). |
| **Amazon FSx for Lustre** | Paralelo POSIX (Linux) | **Cómputo de Alto Rendimiento (`HPC`), Machine Learning, procesamiento de video o simulaciones financieras** que exigen **cientos de GB/s de throughput y millones de IOPS con latencia de sub-milisegundo**. Se integra nativamente con **Amazon S3** (lee datos de un bucket S3 como si fueran archivos locales y escribe los resultados de vuelta a S3). Modos: *Scratch* (temporal, más barato, sin replicación) vs. *Persistent* (replicado en la misma AZ). |
| **Amazon FSx for NetApp ONTAP** | **Multi-protocolo (`NFS`, `SMB`, `iSCSI`)** | Migrar cargas que ya usan **NetApp ONTAP** on-premises o que necesitan acceso simultáneo desde **Linux (NFS) y Windows (SMB)** con funciones avanzadas como *SnapMirror*, clonación instantánea, deduplicación y compresión. |
| **Amazon FSx for OpenZFS** | **NFS** (v3, v4) | Migrar servidores basados en **ZFS** buscando latencias ultra bajas, snapshots *copy-on-write* instantáneos y compresión ZFS sin cambiar la arquitectura. |

---

## 2. Bases de Datos y Caché de Alto Rendimiento

### 2.1 Cuándo usar Caché y cuál elegir: `ElastiCache (Redis vs. Memcached)` vs. `DAX` vs. `RDS Read Replicas`

```mermaid
flowchart TB
  Q{¿Dónde está el cuello de botella de la Base de Datos?}
  Q -->|Consultas SQL pesadas / Reportes BI /<br/>Agregaciones en RDS o Aurora| RR[RDS / Aurora Read Replicas<br/>Hasta 15 réplicas en Aurora]
  Q -->|Repetir las mismas lecturas clave-valor<br/>o guardar sesiones de usuario / rankings| EC[Amazon ElastiCache<br/>Redis o Memcached]
  Q -->|Lecturas repetitivas en DynamoDB<br/>que necesitan microsegundos o tienen Hot Keys| DAX[Amazon DynamoDB Accelerator - DAX]
  Q -->|Funciones AWS Lambda abren miles de<br/>conexiones simultáneas y agotan RDS| PROXY[Amazon RDS Proxy<br/>Connection Pooling]
```

#### 🆚 `ElastiCache for Redis` vs. `ElastiCache for Memcached` (¡Clásico de examen!)
| Característica | **ElastiCache for Redis** | **ElastiCache for Memcached** |
| :--- | :--- | :--- |
| **Alta Disponibilidad (Multi-AZ y Auto-Failover)** | **SÍ** (Replicación y Failover automático). | **NO** (Si muere un nodo, se pierden esos datos de caché). |
| **Persistencia, Backups y Read Replicas** | **SÍ** (AOF / Snapshots a S3 y réplicas de lectura). | **NO** (100% volátil en RAM). |
| **Estructuras avanzadas (`Sorted Sets`)** | **SÍ** → Ideal para **Tablas de Clasificación (*Gaming Leaderboards*)** en tiempo real, Pub/Sub y geolocalización. | **NO** (Solo clave-valor simple). |
| **Seguridad HIPAA / Cifrado / `AUTH`** | **SÍ** (Cifrado en reposo/tránsito, `Redis AUTH`, IAM). | Menos controles nativos de persistencia/HA. |
| **Arquitectura Multi-hilo (*Multithreaded*)** | Single-threaded principalmente (escala por *Sharding* en Cluster Mode). | **SÍ (Multi-hilo nativo):** elegilo solo si el enunciado pide específicamente **"caché simple multi-hilo (*multithreaded*) sin necesidad de alta disponibilidad ni persistencia"**. |

> **🏆 Frase gatillo instantánea:** *"Crear un **Leaderboard (tabla de posiciones)** para un juego móvil en tiempo real con millones de jugadores"* → **`Amazon ElastiCache for Redis` (usando *Sorted Sets*)**.

### 2.2 Optimización en `Amazon RDS` y `Amazon Aurora`
* **Amazon RDS Proxy (¡Pregunta estrella con AWS Lambda!):**
  * **El problema:** Las funciones **AWS Lambda** escalan de 0 a miles de ejecuciones concurrentes en segundos. Cada instancia de Lambda abre una conexión TCP nueva contra la base de datos relacional (`RDS` / `Aurora`), agotando la memoria y el límite de conexiones (`max_connections`) de la base de datos.
  * **La solución:** Poner **Amazon RDS Proxy** entre Lambda y RDS/Aurora. RDS Proxy agrupa y reutiliza las conexiones abiertas (*connection pooling*), **reduce el tiempo de failover en un 66%** manteniendo vivas las conexiones de la app y permite obligar el uso de **autenticación IAM** y credenciales guardadas en **AWS Secrets Manager**. *(Importante: RDS Proxy nunca es público; solo es accesible desde dentro de la VPC).*
* **Amazon Aurora Custom Endpoints y Auto Scaling:**
  * Aurora tiene 1 *Writer Endpoint* y 1 *Reader Endpoint* (que reparte lecturas entre todas las réplicas).
  * **Aurora Custom Endpoints:** Si tenés 3 réplicas pequeñas (`r6g.large`) para el tráfico web normal y 2 réplicas gigantes (`r6g.4xlarge`) para que el equipo de analítica corra reportes pesados sin afectar a los usuarios, creás un **Custom Endpoint** que apunte solo a esas 2 instancias grandes.
  * **Aurora Serverless v2:** Escala su capacidad en **ACUs (*Aurora Capacity Units*)** de forma instantánea y granular (en fracciones de segundo) según la demanda real. Ideal para **cargas variables, impredecibles, multi-tenant o intermitentes** donde no querés aprovisionar ni gestionar tamaños de instancias.

### 2.3 Alto Rendimiento en `Amazon DynamoDB`
* **DynamoDB Accelerator (`DAX`):**
  * Caché en memoria totalmente administrada y compatible con la API de DynamoDB (no tenés que reescribir la lógica de tus consultas).
  * Reduce el tiempo de respuesta de lectura de milisegundos a **microsegundos** y resuelve el problema de **`ProvisionedThroughputExceededException` (Hot Keys / claves muy consultadas)** en lecturas intensivas.
  * *Diferencia con ElastiCache:* `DAX` cachea objetos y *queries/scans* directos de DynamoDB de forma transparente; `ElastiCache` se usa delante de DynamoDB solo si necesitás guardar **resultados ya procesados o cálculos agregados complejos** de tu aplicación.
* **Diseño de Claves de Partición (*Partition Keys*) para evitar *Throttling* (*Hot Partitions*):**
  * Una sola partición en DynamoDB soporta hasta **1.000 WCU (escrituras/seg)** o **3.000 RCU (lecturas/seg)**.
  * Para que el rendimiento escale linealmente, elegí una **Partition Key con alta cardinalidad** (muchos valores únicos distintos, ej. `UserID`, `DeviceID` o agregando un sufijo aleatorio *write sharding*) en lugar de un atributo con pocos valores (como `EstadoPedido = "PENDIENTE"` o `Pais`).
* **DynamoDB Streams + AWS Lambda:**
  * Captura un flujo ordenado en tiempo real de cada inserción, modificación o borrado (`INSERT`, `MODIFY`, `REMOVE`) de ítems en la tabla (retención de **24 horas**). Ideal para disparar una función **Lambda** que envíe un email de bienvenida, actualice un índice en **Amazon OpenSearch** o replique datos. *(También podés enviar cambios de DynamoDB directamente a **Kinesis Data Streams** si necesitás retención mayor a 24 h).*

---

## 3. Cómputo, Contenedores, Serverless y Redes de Alto Rendimiento

### 3.1 EC2 Placement Groups (Grupos de Ubicación — ¡Fija de examen!)
Permiten controlar cómo AWS ubica físicamente tus instancias EC2 en el hardware subyacente según tu prioridad:

| Tipo de Placement Group | Cómo ubica las instancias | Ventaja Principal | Riesgo / Límite y Caso de Uso |
| :--- | :--- | :--- | :--- |
| **`Cluster`** *(Agrupado)* | Todas las instancias **juntas en el mismo rack y en la misma AZ**. | **Baja latencia extrema (10 Gbps a 100 Gbps)** y máximo ancho de banda de red. | Si falla el rack físico, caen todas a la vez.<br/>*Uso:* **HPC, supercomputación, simulaciones fuertemente acopladas**. |
| **`Spread`** *(Distribuido)* | Cada instancia en un **rack físico distinto** (con su propia red y energía). Puede abarcar varias AZs. | **Máximo aislamiento contra fallos simultáneos** para un grupo pequeño de instancias críticas. | **Límite estricto: máximo 7 instancias en ejecución por cada AZ**.<br/>*Uso:* 3 a 5 nodos maestros críticos que **jamás** deben caer juntos. |
| **`Partition`** *(Particionado)* | Divide las instancias en **particiones lógicas** (hasta 7 particiones por AZ); cada partición está en racks físicos distintos y puede tener **cientos de instancias EC2**. | Combina **escala masiva (cientos de instancias)** con aislamiento de fallos entre particiones (las instancias pueden ver en qué partición están vía metadatos). | *Uso:* Sistemas distribuidos grandes que conocen la topología: **Apache Hadoop, HBase, Cassandra, Kafka, HDFS**. |

### 3.2 Aceleración de Red en EC2: `ENA` vs. `EFA`
* **Enhanced Networking (`ENA` — Elastic Network Adapter):** Da mayor ancho de banda (hasta 100 Gbps), más paquetes por segundo (PPS) y menor latencia para cargas generales en VPC.
* **Elastic Fabric Adapter (`EFA`):** Dispositivo de red avanzado para **HPC y Machine Learning en Linux**. Usa **OS-bypass** (permite a las aplicaciones comunicarse directamente con el hardware de red pasando por alto el kernel del sistema operativo mediante MPI/NCCL) dentro de un **Cluster Placement Group**.
  * *Truco:* *"HPC / nodos fuertemente acoplados / MPI en Linux / baja latencia entre instancias"* → **`Cluster Placement Group` + `Elastic Fabric Adapter (EFA)`**.

### 3.3 Contenedores (`ECS` / `EKS` / `Fargate`) y Serverless (`AWS Lambda`)
* **Cuándo elegir `AWS Fargate` sobre `ECS/EKS con instancias EC2`:**
  * Cuando el enunciado pide ejecutar contenedores Docker con la **"menor sobrecarga operativa" (*least operational overhead*)** o **"sin administrar servidores ni parches del sistema operativo ni clústeres EC2"**.
  * **¿Cómo comparten archivos múltiples tareas de `ECS en Fargate`?** Montando un sistema de archivos **`Amazon EFS`** (¡Fargate **NO** soporta montar volúmenes EBS permanentes compartidos entre tareas en el examen clásico; la dupla ganadora en `SAA-C03` es **`ECS Fargate` + `Amazon EFS`**!).
* **Límites y Optimización de `AWS Lambda` (¡Muy preguntado!):**
  * **Tiempo máximo de ejecución:** **15 minutos (900 segundos)**. Si un proceso tarda 25 minutos, **no** entra en una sola ejecución de Lambda → debés usar **`AWS Batch`**, **`ECS Fargate`** o dividirlo en pasos con **`AWS Step Functions`**.
  * **Memoria y CPU:** En Lambda **no configurás los vCPU directamente**; configurás la **Memoria RAM (de 128 MB a 10.240 MB / 10 GB)**. **Al aumentar la memoria RAM asignada, AWS aumenta proporcionalmente la potencia de CPU y de red**. *(Truco: si una función Lambda que hace cálculos pesados de CPU o procesamiento de imágenes anda lenta, la solución es **subirle la memoria configurada**).*
  * **Almacenamiento efímero (`/tmp`):** Cada entorno de ejecución tiene entre **512 MB y 10 GB** en `/tmp` para descargar archivos temporales durante la ejecución. Si necesitás acceso a terabytes de archivos compartidos desde Lambda, montás **`Amazon EFS`**.
  * **Cold Starts (Arranques en frío):** Si una función Lambda crítica necesita responder siempre en milisegundos sin demora inicial al escalar (especialmente si está conectada a una VPC o escrita en Java/.NET), activás **`Provisioned Concurrency` (Concurrencia aprovisionada)** para mantener entornos precalentados listos.

---

## 4. Cazador de Palabras Clave del Dominio 3 (SAA-C03)

| Si el enunciado del examen menciona... | La solución arquitectónica correcta es... |
| :--- | :--- |
| *"Subir archivos de más de 100 MB o 5 GB a S3 de la forma más rápida y resiliente a cortes de red"* | **`S3 Multipart Upload`** (+ **`S3 Transfer Acceleration`** si los usuarios están en otros continentes). |
| *"Aumentar los IOPS o el throughput de un volumen EBS de propósito general sin aumentar su tamaño en GB"* | Migrar de `gp2` a **`EBS gp3`**. |
| *"Base de datos en EC2 que requiere 50.000 IOPS sostenidos y latencia de sub-milisegundo"* | Volumen **`EBS Provisioned IOPS SSD (io1 / io2 / io2 Block Express)`**. |
| *"Conectar el mismo volumen de bloques EBS a múltiples instancias EC2 en la misma AZ con un sistema de archivos cluster-aware"* | **`EBS Multi-Attach`** con volumen **`io1` o `io2`**. |
| *"Compartir archivos entre cientos de instancias EC2 Linux, contenedores Fargate o funciones Lambda en varias AZs"* | **`Amazon EFS` (Elastic File System)**. |
| *"Sistema de archivos compartido para cargas HPC o Machine Learning integrado directamente con un bucket S3"* | **`Amazon FSx for Lustre`**. |
| *"Carpetas compartidas nativas Windows (SMB/NTFS) integradas con Active Directory"* | **`Amazon FSx for Windows File Server`**. |
| *"Sistema de archivos empresarial multi-protocolo (NFS + SMB + iSCSI) con SnapMirror y clonación"* | **`Amazon FSx for NetApp ONTAP`**. |
| *"Tabla de posiciones (Leaderboard) en tiempo real para videojuegos con millones de usuarios"* | **`Amazon ElastiCache for Redis`** (con *Sorted Sets*). |
| *"Caché en memoria simple y multi-hilo (multithreaded) donde no importa perder los datos si cae un nodo"* | **`Amazon ElastiCache for Memcached`**. |
| *"Acelerar lecturas en DynamoDB de milisegundos a microsegundos sin cambiar el código de la aplicación"* | **`Amazon DynamoDB Accelerator (DAX)`**. |
| *"Funciones AWS Lambda agotan el límite de conexiones abiertas de una base de datos RDS/Aurora"* | **`Amazon RDS Proxy`** entre Lambda y la base de datos. |
| *"Base de datos relacional compatible con MySQL/PostgreSQL que escale sola e instantáneamente ante cargas impredecibles"* | **`Amazon Aurora Serverless v2`**. |
| *"Instancias EC2 para HPC fuertemente acopladas que necesitan la menor latencia de red posible entre sí en una sola AZ"* | **`Cluster Placement Group`** + **`Elastic Fabric Adapter (EFA)`**. |
| *"Máximo 5 instancias críticas donde ninguna debe compartir el mismo rack físico"* | **`Spread Placement Group`** (máximo 7 instancias por AZ). |
| *"Clúster grande de Hadoop, Cassandra o Kafka de 100 instancias aislado por grupos de racks"* | **`Partition Placement Group`**. |
| *"Una función AWS Lambda tarda demasiado haciendo cálculos intensivos de CPU"* | **Aumentar la memoria RAM asignada** a la función Lambda (aumenta proporcionalmente la vCPU). |
| *"Eliminar el tiempo de arranque en frío (Cold Start) de una función Lambda crítica"* | Activar **`Lambda Provisioned Concurrency`**. |
| *"Escalar el rendimiento de múltiples túneles Site-to-Site VPN más allá de 1.25 Gbps"* | **`AWS Transit Gateway` con `ECMR (Equal Cost Multipath Routing)` habilitado**. |
| *"Error de capacidad insuficiente al lanzar nuevas instancias en un Cluster Placement Group"* | **Detener (`Stop`) todas las instancias del Cluster Placement Group y volver a iniciarlas (`Start`)**. |
| *"Ver utilización de memoria RAM, swap y espacio en disco de instancias EC2 en CloudWatch"* | **Instalar el `CloudWatch Agent` unificado en las instancias EC2**. |
| *"Ver consumo de CPU y memoria por cada proceso o hilo del SO dentro de una instancia RDS"* | **Habilitar `RDS Enhanced Monitoring`**. |
| *"Escalar automáticamente la cantidad de réplicas de lectura de Amazon Aurora en picos de lectura"* | **`Amazon Aurora Auto Scaling`**. |
| *"Acelerar consultas de Amazon Athena sobre archivos JSON en S3 y bajar el costo por consulta"* | **Transformar los archivos al formato columnar `Apache Parquet`**. |
| *"Personalizar respuestas en CloudFront según `User-Agent` o comprimir archivos al vuelo"* | **`Lambda@Edge`** en **`Amazon CloudFront`**. |
| *"API GraphQL administrada que combina múltiples orígenes de datos en secuencia"* | **`AWS AppSync`** con **Pipeline Resolvers**. |
| *"Conservar el contenido de la memoria RAM al detener una instancia EC2 para que arranque rápido"* | **`EC2 Hibernation`** (guarda la RAM en el volumen raíz EBS cifrado). |
| *"Compartir Transit Gateways, subredes o reglas de Route 53 Resolver entre cuentas de una Organización"* | **`AWS Resource Access Manager (AWS RAM)`**. |
