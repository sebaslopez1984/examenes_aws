# ☁️ Dominio 1: Diseñar arquitecturas seguras (30%)

**Examen:** AWS Certified Solutions Architect – Associate (`SAA-C03`)  
**Peso oficial en el examen:** **30%** (el dominio de mayor peso).

En `CLF-C02` te preguntaban *qué es* cada servicio de seguridad. En **`SAA-C03`** el examen te plantea un escenario con 2 o 3 servicios conectados y te pide elegir la arquitectura **más segura** (*most secure*) o con **menor sobrecarga operativa** (*least operational overhead*). Acá tenés todos los patrones, arquitecturas y trampas de examen de este dominio.

---

## 1. Diseño de Acceso Seguro a los Recursos de AWS (IAM, Identidad y Multi-Cuenta)

### 1.1 Lógica de Evaluación de Políticas en IAM (¡Regla de Oro de Examen!)
Cuando una identidad (usuario o rol) intenta ejecutar una acción en AWS, IAM evalúa múltiples capas de políticas. **Para que una acción sea permitida, TODAS las capas aplicables deben permitirla:**

```mermaid
flowchart LR
  START[Solicitud API] --> DENY{¿Hay un DENY<br/>explícito en alguna capa?}
  DENY -->|Sí| BLOCK[❌ DENEGADO FINAL]
  DENY -->|No| SCP{¿La SCP de<br/>Organizations lo permite?}
  SCP -->|No| BLOCK
  SCP -->|Sí| RES{¿Resource-based<br/>Policy lo permite?}
  RES --> PB{¿Permissions Boundary<br/>lo permite?}
  PB -->|No| BLOCK
  PB -->|Sí| ID{¿Identity-based<br/>Policy tiene ALLOW?}
  ID -->|No| BLOCK
  ID -->|Sí| OK[✅ PERMITIDO]
```

1. **Deny implícito por defecto:** todo está prohibido hasta que exista un `Allow`.
2. **Deny explícito gana SIEMPRE:** si cualquier política (SCP, IAM, Bucket Policy, Permissions Boundary) tiene `"Effect": "Deny"`, la acción se bloquea sin importar cuántos `Allow` existan.
3. **Intersección de límites (*Permissions Boundary* y *SCPs*):**
   * Ni las **SCPs** (a nivel cuenta/OU) ni los **Permissions Boundaries** (a nivel usuario/rol IAM) **otorgan permisos por sí solos**.
   * Funcionan como un **"techo máximo"** (filtro): el permiso efectivo es la **intersección** entre lo que permite el *Boundary/SCP* y lo que permite la *Identity-based Policy*.
   * *Ejemplo típico de examen:* Un rol tiene `AdministratorAccess` (Identity Policy), pero tiene un *Permissions Boundary* que solo permite `AmazonS3FullAccess` y `AmazonEC2FullAccess`. ¿Puede crear una tabla en DynamoDB? **No**, porque está fuera del Boundary.

### 1.2 Acceso Entre Cuentas (*Cross-Account Access*)
En `SAA-C03` aparecen muchísimo escenarios donde la **Cuenta A** necesita acceder a recursos de la **Cuenta B**. Hay dos patrones principales:

| Patrón | Cómo funciona | Cuándo elegirlo en el examen |
| :--- | :--- | :--- |
| **1. Cross-Account IAM Role (`sts:AssumeRole`)** | La Cuenta B crea un **IAM Role** con una *Trust Policy* que confía en la Cuenta A. El usuario/servicio de la Cuenta A asume el rol y recibe credenciales temporales de STS. | Cuando el servicio de destino **NO** soporta políticas basadas en recursos (ej. **DynamoDB, RDS, EC2, EKS**) o cuando el usuario necesita hacer múltiples acciones operando "como si estuviera dentro" de la Cuenta B. |
| **2. Resource-Based Policy** (ej. *S3 Bucket Policy*, *SNS*, *SQS*, *Lambda*, *KMS Key Policy*) | El recurso en la Cuenta B tiene una política adjunta que autoriza directamente al `Principal` de la Cuenta A (y el usuario en la Cuenta A también tiene permiso IAM en su propia cuenta). | Cuando querés acceso directo desde el código/instancia **sin cambiar de rol** (asumir un rol descarta temporalmente tus permisos originales de la Cuenta A). Muy usado para **S3, SQS, SNS y KMS**. |

> **⚠️ Trampa clásica — Acceso a un Bucket S3 con cifrado `SSE-KMS` desde otra cuenta:**
> Si una instancia EC2 o función Lambda en la **Cuenta A** necesita leer/escribir objetos en un bucket S3 de la **Cuenta B** que está cifrado con una clave KMS (`SSE-KMS` con Customer Managed Key), **NO alcanza con dar permisos en S3**. Necesitás **4 piezas**:
> 1. La **IAM Policy** del rol en la Cuenta A debe permitir `s3:GetObject`/`s3:PutObject` **Y ADEMÁS** `kms:Decrypt`/`kms:GenerateDataKey`.
> 2. La **Bucket Policy** en la Cuenta B debe permitir el acceso al rol de la Cuenta A.
> 3. La **KMS Key Policy** en la Cuenta B debe autorizar al rol de la Cuenta A a usar la clave.
> 4. La clave KMS debe ser una **Customer Managed Key (CMK)** (las claves *AWS Managed* como `aws/s3` **no** permiten modificar su Key Policy para accesos cross-account).

> **🔐 Seguridad con Terceros (`ExternalId`):**
> Si contratás una empresa externa (SaaS de monitoreo o auditoría) y le das acceso a tu cuenta mediante un **Cross-Account IAM Role**, siempre debés exigir una condición **`sts:ExternalId`** en la *Trust Policy* del rol. Esto evita el **"problema del diputado confuso" (*confused deputy problem*)**, impidiendo que otro cliente de ese mismo proveedor SaaS use el servicio para espiar tu cuenta.

### 1.3 Gobernanza Multi-Cuenta: Organizations, SCPs y Control Tower

Cuando una empresa crece, no mete todo en una sola cuenta de AWS. Separa los entornos en **múltiples cuentas** (Desarrollo, Producción, Auditoría, etc.) y usa estos tres conceptos para mantener el orden y la seguridad:

#### 1. AWS Organizations (El "edificio" y sus departamentos)
Es el servicio que te permite agrupar y administrar **múltiples cuentas de AWS** desde un solo lugar, como si fuera el organigrama de una empresa.
* **Estructura en árbol:** Hay una cuenta maestra (**Management Account**), debajo creás carpetas llamadas **Unidades Organizativas (OUs)** (por ejemplo: *OU Desarrollo*, *OU Producción*) y adentro metés las cuentas individuales.

#### 2. Service Control Policies — SCPs (Las "reglas máximas")
Son políticas de seguridad que se enganchan en el árbol de Organizations para **poner un techo máximo de permisos** (dicen *qué es lo máximo que se puede hacer*, pero no otorgan permisos por sí solas).
* **Herencia hacia abajo:** Si aplicás una SCP a la raíz (**Root**), afecta a todas las OUs y cuentas de abajo. Si la aplicás a una **OU**, afecta a todas las cuentas de esa carpeta. Si la aplicás a una **cuenta individual**, solo afecta a esa cuenta.
* **⚠️ Regla de oro (¡Trampa de examen!):**
  * **NO afectan a la Management Account** (la cuenta administradora principal no se puede bloquear a sí misma con una SCP).
  * **SÍ afectan a TODOS en las cuentas miembro**, incluso al usuario **Root** de cada cuenta hija.
* **Caso típico de examen:**
  > *"La empresa quiere asegurarse de que ninguna cuenta de la OU de Desarrollo pueda lanzar servidores fuera de `us-east-1` ni borrar el registro de auditoría de CloudTrail."*
  * **Solución:** Crear una **SCP** en la OU de Desarrollo con un `Deny` explícito usando la condición `aws:RequestedRegion` (para bloquear regiones) o sobre la acción `cloudtrail:StopLogging` (para proteger los logs).

#### 3. AWS Control Tower (El "constructor automático" de todo lo anterior)
Armar toda la estructura multi-cuenta, configurar logs y escribir reglas desde cero lleva mucho trabajo. **Control Tower** es una capa que se monta *encima* de Organizations para automatizar todo siguiendo las mejores prácticas de AWS.
* **¿Qué hace?** Despliega automáticamente una **Landing Zone** (la arquitectura base multi-cuenta lista para usar). Crea por vos cuentas especiales como la de **Log Archive** (para centralizar todos los logs) y la de **Audit** (para equipos de seguridad).
* **Guardrails (Controles o barreras de seguridad):** Son reglas prearmadas que aplicás con un par de clics. Hay dos tipos principales:
  * **Preventivos (*Preventive*):** **Impiden** que una acción prohibida ocurra *antes* de que se ejecute (ej. bloquear el borrado de un bucket de logs). *¿Qué usa por debajo? → **SCPs**.*
  * **Detectivos (*Detective*):** **Alertan / detectan** si un recurso *ya creado* incumple una norma (ej. alguien creó un volumen EBS sin cifrar). *¿Qué usa por debajo? → **AWS Config Rules**.*


**💡 Resumen en 1 línea para memorizar:**
* **Organizations:** Agrupa cuentas en carpetas (OUs).
* **SCPs:** Ponen el límite máximo de permisos (incluso al Root de las cuentas hijas).
* **Control Tower:** Automatiza el armado de la *Landing Zone* y te da *Guardrails* listos para usar.
---

### 1.4 Federación de Identidades, SSO, Active Directory y Cognito

| Escenario en el enunciado | Solución de Arquitectura Correcta |
| :--- | :--- |
| Empleados corporativos quieren entrar a **múltiples cuentas de AWS** y apps empresariales con **Single Sign-On (SSO)** | **AWS IAM Identity Center** (antes AWS SSO). Puede usar su propio directorio o conectarse al IdP de la empresa (Okta, Azure AD, Active Directory). |
| Integrar **Microsoft Active Directory on-premises** para que usuarios de AD inicien sesión en AWS o unan instancias EC2 Windows al dominio | **AWS Directory Service**:<br/>• **AWS Managed Microsoft AD:** directorio AD completo en AWS; permite establecer una **relación de confianza (*Forest Trust*)** unidireccional o bidireccional con el AD on-premises. Necesario para **Amazon RDS for SQL Server / FSx for Windows**.<br/>• **AD Connector:** es solo un **proxy** que reenvía las solicitudes de autenticación al AD on-premises (sin guardar datos en la nube). Requiere VPN o Direct Connect activa.<br/>• **Simple AD:** directorio básico compatible con Samba 4 para pocas cuentas, **no** soporta trusts con AD on-premises. |
| Usuarios finales de una **app móvil o web** necesitan registrarse, iniciar sesión (incluso con Google/Facebook/Apple o MFA) y validar un token JWT en **API Gateway / ALB** | **Amazon Cognito User Pools** (directorio de usuarios que maneja el *sign-up / sign-in* y emite tokens JWT). |
| Usuarios de una app móvil/web necesitan **subir archivos directamente a un bucket S3 o escribir en una tabla DynamoDB** sin pasar por el servidor backend | **Amazon Cognito Identity Pools (Federated Identities):** intercambia el token de login (de un User Pool o de Google/Facebook/SAML) por **credenciales temporales de AWS (STS)** asociadas a un IAM Role. |

> **🎯 Truco de memoria rápida (Directory Service):**
> * *"Sin almacenar credenciales en AWS / redirigir autenticación al AD local"* → **AD Connector**.
> * *"Relación de confianza (Trust) con AD local / RDS for SQL Server con Windows Auth / FSx for Windows"* → **AWS Managed Microsoft AD**.

---

## 2. Diseño de Redes, Cargas de Trabajo y Aplicaciones Seguras

### 2.1 Arquitectura VPC Multicapa y Encadenamiento de Security Groups (*SG Referencing*)
El diseño clásico y más preguntado en `SAA-C03` es la **arquitectura de 3 capas (Three-Tier Architecture)** repartida en al menos 2 AZs:

```mermaid
flowchart LR
  INET((Internet)) --> IGW[Internet Gateway]
  IGW --> ALB[ALB en Subredes Públicas<br/>SG-ALB: Allow 443 desde 0.0.0.0/0]
  ALB --> APP[Instancias EC2 / ECS en Subredes Privadas App<br/>SG-APP: Allow 8080 SOLO desde SG-ALB]
  APP --> DB[(RDS / Aurora en Subredes Privadas DB<br/>SG-DB: Allow 3306/5432 SOLO desde SG-APP)]
  APP --> NAT[NAT Gateway en Subred Pública]
  NAT --> IGW
```

* **Encadenamiento de Security Groups (*Security Group Referencing* — ¡Fija de examen!):**
  - **El problema de usar IPs (`CIDR`):** Cuando el Auto Scaling Group crea o borra instancias EC2 por cambios de tráfico, las IPs cambian todo el tiempo. Si configurás reglas por IP, tendrías que actualizar el firewall a mano cada vez que nace un servidor nuevo.
  - **La solución (el "truco de las pulseras VIP"):** En vez de poner una IP en el origen (`Source`), **ponés el ID del Security Group de la capa anterior**. No importa si tenés 2 o 500 instancias con IPs aleatorias: todas nacen con el mismo Security Group y pasan automáticamente.
    ```text
    Internet ──(443)──► [ SG-ALB ] ──(8080)──► [ SG-APP ] ──(3306/5432)──► [ SG-DB ]
    ```
  - **Cómo queda la cadena de seguridad:**
    - `SG-ALB` (Balanceador): Permite entrada `HTTPS (443)` desde cualquier lugar de Internet (`0.0.0.0/0`).
    - `SG-APP` (Servidores EC2 / ECS): Permite entrada `HTTP (8080)` **únicamente desde `SG-ALB`**. *(Si alguien intenta saltearse el balanceador y pegarle directo a la IP de una EC2, es bloqueado).*
    - `SG-DB` (Base de datos): Permite entrada `3306 (MySQL) / 5432 (PostgreSQL)` **únicamente desde `SG-APP`**. *(Ni Internet ni el balanceador pueden tocar la BD directamente).*
  - *Detalle técnico:* Referenciar un Security Group funciona dentro de la misma **VPC**, entre VPCs distintas vía **VPC Peering** (si están en la misma Región) y a través de **AWS Transit Gateway** (si tiene habilitado el soporte de referencias de SG).

### 2.2 Security Groups vs. Network ACLs (NACLs) en Escenarios de Examen

| Aspecto | Security Group (SG) | Network ACL (NACL) |
| :--- | :--- | :--- |
| **Nivel donde actúa** | **Instancia / ENI** (interfaz de red) | **Subred completa** |
| **Estado** | **Stateful (con estado):** si permitís la entrada, la respuesta sale sola sin importar las reglas de salida. | **Stateless (sin estado):** tenés que permitir explícitamente el puerto de entrada **Y los puertos efímeros (`1024-65535`)** en la dirección contraria para que vuelva la respuesta. |
| **Tipos de reglas** | **Solo `ALLOW`** (no podés bloquear una IP puntual). | **`ALLOW` y `DENY`** (evaluadas por número de regla de menor a mayor, ej. regla 90 antes que regla 100). |
| **Pregunta típica de SAA-C03** | *"Asegurar que las instancias EC2 solo acepten tráfico proveniente del Application Load Balancer"* → **Referenciar el SG del ALB en el SG de EC2**. | *"Bloquear inmediatamente un conjunto de 5 direcciones IP maliciosas que atacan la aplicación detrás de un NLB/EC2"* → **Regla `DENY` en la NACL** (o AWS WAF si hay ALB/CloudFront). |

### 2.3 Conectividad Privada a Servicios sin Salir a Internet (VPC Endpoints y PrivateLink)
Cuando instancias en subredes privadas necesitan conectarse a otros servicios de AWS y el enunciado exige **"que el tráfico NO pase por la Internet pública"** (o querés **ahorrar el enorme costo por GB del NAT Gateway**):

| Tipo de Endpoint | Servicios Soportados | Cómo funciona por dentro | Costo y Seguridad |
| :--- | :--- | :--- | :--- |
| **VPC Gateway Endpoint** | **ÚNICAMENTE `Amazon S3` y `Amazon DynamoDB`** *(¡Memorizalo!)* | Agrega una entrada con un *prefix list* (`pl-xxxx`) en la **Route Table** de la subred privada. No usa ENI ni Security Groups. | **100% GRATIS**. Se asegura con **VPC Endpoint Policies** y **S3 Bucket Policies** usando la condición `aws:sourceVpce` o `aws:SourceVpc`. |
| **VPC Interface Endpoint (`AWS PrivateLink`)** | Casi todos los demás servicios de AWS (`SQS`, `SNS`, `KMS`, `Secrets Manager`, `SSM`, `ECR`, `CloudWatch`, `Kinesis` y también `S3` si se accede desde **on-premises** vía Direct Connect/VPN). | Crea una **ENI (interfaz de red con IP privada)** dentro de tu subred y usa DNS privado. | **Se paga por hora + GB procesado**. Se protege con **Security Groups** (debe permitir entrada en puerto `443` desde la VPC) + Endpoint Policy. |

> **🔥 Caso estrella de `SAA-C03` — Exponer un microservicio propio a otras VPCs o cuentas:**
> * **Problema:** Una empresa tiene un microservicio en su VPC y quiere que decenas de clientes (en sus propias VPCs de otras cuentas de AWS) lo consuman de forma privada, **incluso si las VPCs tienen rangos de IP (CIDR) superpuestos**, y sin abrir el acceso a toda la red del otro.
> * **Solución ganadora:** Colocar un **Network Load Balancer (NLB)** delante del servicio, crear un **VPC Endpoint Service (AWS PrivateLink)** y que los clientes se conecten mediante un **Interface VPC Endpoint**.
> * **¿Por qué NO usar VPC Peering acá?** Porque VPC Peering **no funciona si hay CIDRs superpuestos**, expone el enrutamiento entre ambas redes y no escala bien para decenas de clientes externos.

### 2.4 Acceso Seguro a Instancias EC2 Privadas: Session Manager vs. Bastion Host

Antes, si querías entrar a administrar un servidor privado (sin IP pública), tenías que armar un **Bastion Host** (un servidor puente en una subred pública), abrir los puertos de administración (`22` SSH para Linux o `3389` RDP para Windows) y repartir llaves SSH entre todo tu equipo. Eso era incómodo, caro y peligroso.

La solución moderna y favorita del examen **SAA-C03** (por tener la **menor carga operativa** —*LEAST operational overhead*— y ser la **más segura**) es **AWS Systems Manager Session Manager**:

* **¿Por qué gana siempre en el examen?**
  * **No abrís puertos:** No hace falta abrir el puerto `22 (SSH)` ni el `3389 (RDP)` en el Security Group.
  * **Sin llaves ni servidores extra:** No administrás *Key Pairs* (claves SSH) ni pagás una instancia EC2 extra solo para hacer de puente (*Bastion Host*).
  * **Auditoría total:** Podés guardar el historial de todos los comandos que ejecutó cada administrador en **Amazon S3** o **CloudWatch Logs**, y auditar quién inició sesión desde **AWS CloudTrail**.

* **Checklist de 3 requisitos para que funcione en una subred privada sin Internet:**
  1. **Agente instalado:** La instancia EC2 debe tener el **SSM Agent** (ya viene preinstalado por defecto en *Amazon Linux 2 / 2023* y *Ubuntu*).
  2. **Permiso IAM:** La EC2 necesita un **Rol IAM (Instance Profile)** adjunto con la política **`AmazonSSMManagedInstanceCore`**.
  3. **Camino de red hacia SSM:** Como la instancia está en una subred privada sin Internet, necesita poder comunicarse con el servicio SSM usando un **NAT Gateway** o, si no hay salida a Internet en absoluto, creando **VPC Interface Endpoints** para:
     * `ssm`
     * `ssmmessages`
     * `ec2messages`

**💡 Resumen en 1 línea para memorizar:**
* *¿Te piden conectarte de forma segura a una EC2 privada con la menor carga operativa y sin abrir puertos 22/3389?* → **AWS Systems Manager Session Manager** (Rol IAM `AmazonSSMManagedInstanceCore` + SSM Agent + NAT Gateway o Interface Endpoints).
---

### 2.5 Seguridad Perimetral: WAF, Shield, Network Firewall y Firewall Manager

| Servicio | Qué resuelve en un escenario de arquitectura |
| :--- | :--- |
| **AWS WAF** | Protege contra ataques **Capa 7 (HTTP/HTTPS)**: SQL Injection (SQLi), Cross-Site Scripting (XSS), bloqueo por país (*Geo-Match*), bloqueo de IPs maliciosas y **Rate-Based Rules** (bloquea automáticamente una IP si supera X peticiones en 5 minutos, ideal contra ataques DDoS de capa 7 o fuerza bruta).<br/>**¿Dónde se puede adjuntar?** `CloudFront`, `Application Load Balancer (ALB)`, `API Gateway`, `AWS AppSync` y `Cognito User Pools`. *(¡Ojo: NO se adjunta a NLB ni directamente a una EC2 ni a un bucket S3 solo!)* |
| **AWS Shield Advanced** | Protección DDoS avanzada (Capas 3, 4 y 7) para `CloudFront`, `Route 53`, `ALB`, `Global Accelerator` y `Elastic IP (EC2)`. Incluye acceso 24/7 al **SRT/DRT (Shield Response Team)** y **protección financiera contra picos de factura** causados por un escalado durante un ataque DDoS. |
| **AWS Network Firewall** | Firewall de red a nivel **VPC** (Capas 3 a 7). Casos clave de examen:<br/>• **Filtrar tráfico SALIENTE desde la VPC por nombre de dominio (FQDN)** (ej. permitir que las EC2 privadas solo salgan a `*.example.com` por HTTPS).<br/>• Inspección profunda de paquetes (DPI) y prevención de intrusiones (**IPS** / reglas Suricata) para todo el tráfico que entra/sale del Internet Gateway, VPN o Transit Gateway. |
| **AWS Firewall Manager** | **Gobernanza centralizada multi-cuenta** (integrado con AWS Organizations): aplica automáticamente reglas de `WAF`, `Shield Advanced`, `Security Groups`, `Network Firewall` y políticas de `Route 53 Resolver DNS Firewall` a todas las cuentas y recursos nuevos que se creen en la organización. |

### 2.6 Detección de Amenazas, Vulnerabilidades y Remediación Automática
En `SAA-C03` suelen pedirte **automatizar la respuesta** ante un incidente sin intervención humana:

```mermaid
flowchart LR
  SRC[GuardDuty / Config / Inspector] -->|Hallazgo / No conformidad| EB[Amazon EventBridge<br/> o SSM Automation]
  EB -->|Dispara acción automática| ACT[AWS Lambda / Systems Manager<br/>Ej: aislar EC2, revocar rol, cerrar bucket S3]
  EB -->|Notifica al equipo SecOps| SNS[Amazon SNS -> Email / Slack]
```

* **Amazon GuardDuty:** Analiza continuamente **CloudTrail Event Logs**, **VPC Flow Logs**, **DNS Query Logs**, **EKS Audit Logs**, **S3 Data Events**, **RDS Login Activity** y volúmenes **EBS (Malware Protection)** usando Machine Learning. Detecta minería de criptomonedas, comunicación con servidores Command & Control (C&C), exfiltración de datos o credenciales comprometidas.
  * *Patrón de examen:* GuardDuty **detecta**, pero **no bloquea** por sí solo. Para bloquear automáticamente la IP atacante, hacés: **`GuardDuty` → `Amazon EventBridge` → `AWS Lambda`** (que actualiza una **NACL** o un **IP Set de AWS WAF**).
* **Amazon Inspector:** Escanea automáticamente **instancias EC2** (usando el **SSM Agent**, sin necesitar un agente propio adicional), **imágenes de contenedores en Amazon ECR** (al hacer `push`) y **funciones AWS Lambda** (código y dependencias) en busca de vulnerabilidades de software (**CVEs**) y exposición de red no deseada.
* **Amazon Macie:** Usa ML y patrones (regex) para descubrir **datos sensibles (PII, tarjetas de crédito, datos médicos HIPAA, credenciales)** dentro de buckets de **Amazon S3**. También se integra con **EventBridge** para alertar o remediar automáticamente si alguien sube un archivo con PII a un bucket compartido.
* **AWS Config:** Evalúa si la configuración de tus recursos cumple las políticas de la empresa (ej. `s3-bucket-public-read-prohibited`, `encrypted-volumes`, `iam-user-mfa-enabled`) y guarda el **historial completo de configuración en el tiempo**.
  * **Remediación automática sin código:** AWS Config puede ejecutar directamente documentos de **AWS Systems Manager Automation (`SSM Automation`)** (ej. `AWS-DisableS3BucketPublicReadWrite`) para corregir el recurso al instante.

---

## 3. Controles de Seguridad de Datos, Cifrado y Secretos

### 3.1 Los 4 Métodos de Cifrado en Reposo en Amazon S3 (¡Fija absoluta!)
Todos los objetos nuevos en S3 se cifran por defecto con `SSE-S3`, pero el examen evalúa cuándo elegir cada uno según los requisitos de auditoría y control de claves:

| Método | Quién administra la clave y quién hace el cifrado | Frase gatillo en el examen `SAA-C03` |
| :--- | :--- | :--- |
| **`SSE-S3`** *(Server-Side Encryption with S3-Managed Keys)* | AWS administra la clave (`AES-256`) y S3 cifra el objeto. | *"Cifrado en reposo con la menor sobrecarga operativa y sin costo adicional de gestión de claves"*. |
| **`SSE-KMS`** *(Server-Side Encryption with KMS Keys)* | La clave vive en **AWS KMS** (podés usar una Customer Managed Key) y S3 cifra el objeto. | *"Se requiere **auditar quién y cuándo usó la clave de cifrado** (vía CloudTrail)", "controlar permisos sobre la clave por separado" o "rotar la clave anualmente o bajo demanda"*. |
| **`SSE-C`** *(Server-Side Encryption with Customer-Provided Keys)* | **El cliente guarda y administra sus propias claves fuera de AWS** y las envía en cada petición HTTPS; S3 cifra/descifra en memoria y descarta la clave. | *"La empresa quiere que AWS haga el cifrado en el servidor, pero **exige mantener el control total de las claves en su propio data center** sin almacenarlas en AWS"*. (Requiere **HTTPS** obligatorio). |
| **Client-Side Encryption** | **El cliente cifra el archivo en su propia aplicación ANTES de subirlo** (usando *AWS Encryption SDK* o *S3 Encryption Client*). | *"Los datos deben estar cifrados **antes de salir del servidor on-premises** / AWS nunca debe recibir los datos en texto plano"*. |

> **⚠️ Trampa de rendimiento y costo con `SSE-KMS` en S3:**
> Cuando tenés millones de objetos en S3 cifrados con `SSE-KMS`, cada lectura/escritura hace una llamada a la API de KMS. Eso puede generar altos costos y chocar contra la **cuota de peticiones por segundo (throttling) de AWS KMS** (5.500 a 30.000 req/s según la región).
> * **Solución de examen:** Activar **S3 Bucket Keys**. Esto genera una clave a nivel de bucket temporal a partir de KMS y **reduce las llamadas y el costo de KMS hasta en un 99%**.

> **🔒 Cómo obligar a que todas las conexiones a S3 usen HTTPS (Cifrado en tránsito):**
> En una **S3 Bucket Policy**, agregás una regla con `"Effect": "Deny"`, `"Principal": "*"` y la condición booleana:
> `"Condition": { "Bool": { "aws:SecureTransport": "false" } }`.
> *(Trampa: nunca uses `"Allow"` con `aws:SecureTransport: true` porque si no ponés Principal específico terminarías haciendo público el bucket a cualquiera que entre por HTTPS).*

### 🔐 3.2 Patrones de Acceso Seguro a S3
**Temas clave:** OAC · Presigned URLs · Access Points · Object Lock vs. Glacier Vault Lock

---

*  CloudFront + S3 Privado con Origin Access Control (OAC)
> **Nota:** **OAC** es el reemplazo moderno de OAI (*Origin Access Identity*).

Si servís una web estática o archivos privados a través de Amazon CloudFront, el bucket de S3 **nunca** debe ser público.

* Paso 1: Activá **Block Public Access** en el bucket S3 (100% privado).
* Paso 2: Configurá un **Origin Access Control (OAC)** en tu distribución de CloudFront.
* Paso 3: Agregá una **S3 Bucket Policy** que solo permita `s3:GetObject` al servicio `cloudfront.amazonaws.com`, restringida específicamente al **ARN de tu distribución**.

### 🆚 ¿Cuándo usar CloudFront Signed URLs vs. Signed Cookies?
*(Ideal para contenido premium o de pago distribuido por CloudFront)*

| Mecanismo | Alcance | Caso de Uso Típico |
| :--- | :--- | :--- |
| **Signed URL** | **1 archivo individual** (acceso temporal) | Descarga de un instalador o un PDF que compró un usuario. |
| **Signed Cookies** | **Múltiples archivos** sin cambiar sus URLs | Segmentos `.ts` de un video en streaming HLS o toda el área de suscriptores de un diario. |

---

* S3 Presigned URLs (URLs Prefirmadas)
Permiten que un usuario (**sin cuenta de AWS**) suba (`PUT`) o descargue (`GET`) un objeto específico directamente hacia/desde un bucket S3 privado por un tiempo limitado.

### 💡 Ventaja arquitectónica clave
Si los usuarios necesitan subir archivos pesados (ej. **videos de 5 GB**):
* ❌ **Mal enfoque:** Pasar el archivo por tu servidor EC2, Lambda o API Gateway (API Gateway tiene un límite de payload de **10 MB**).
* ✅ **Buen enfoque:** Tu backend genera y devuelve una **S3 Presigned URL**, y el navegador del usuario sube el archivo **directamente a S3**.

---

* S3 Access Points
Cuando un mismo bucket S3 (por ejemplo, un **Data Lake**) es compartido por decenas de equipos o aplicaciones con distintos permisos:

* **El problema:** La *Bucket Policy* se vuelve inmanejable o supera el límite de **20 KB**.
* **La solución:** Creás un **S3 Access Point** para cada equipo o aplicación, cada uno con su propia política dedicada.
* **Extra de seguridad:** Podés restringir cada Access Point para que solo sea accesible desde una **VPC específica**.

---

* ** Inmutabilidad (WORM — *Write Once, Read Many*)
    * ** S3 Object Lock *(requiere S3 Versioning activado)*
Impide borrar o modificar una versión de un objeto durante un periodo de retención:

| Modo / Opción | ¿Quién puede borrar o acortar la retención? | Caso de Uso Típico |
| :--- | :--- | :--- |
| **Compliance Mode** *(Cumplimiento)* | **NADIE** (ni siquiera el usuario **Root**) hasta que venza el plazo. | Regulaciones financieras o legales estrictas en S3. |
| **Governance Mode** *(Gobernanza)* | Solo un administrador con el permiso especial `s3:BypassGovernanceRetention`. | Proteger contra borrados accidentales manteniendo una vía de escape administrativa. |
| **Legal Hold** *(Retención Legal)* | **Indefinida** (sin fecha de vencimiento) hasta que alguien con `s3:PutObjectLegalHold` la quite. | Bloquear archivos mientras dura un juicio o una auditoría. |

* ** S3 Glacier Vault Lock
    * ** Aplica políticas **WORM inmutables** directamente sobre una bóveda (*vault*) de S3 Glacier.
    * ** Una vez que la política se valida y se bloquea tras **24 horas**, **nadie puede cambiarla**.

---

## ⚡ Resumen Rápido para el Examen (SAA-C03)
* **Web estática o archivos privados por CloudFront** → `OAC` + `Block Public Access`.
* **1 archivo pago temporal / muchos archivos pagos** → `Signed URL` / `Signed Cookies`.
* **Subida directa de archivos grandes desde el cliente** → `S3 Presigned URL (PUT)`.
* **Data Lake compartido con Bucket Policy > 20 KB** → `S3 Access Points`.
* **Ni Root puede borrar en S3** → `Object Lock (Compliance Mode)`.
* **Retención sin fecha de fin (juicio/auditoría)** → `Object Lock (Legal Hold)`.
* **Política WORM bloqueada en Glacier** → `Glacier Vault Lock`.

### 3.3 AWS KMS vs. AWS CloudHSM y Cifrado de EBS / RDS

| Servicio | Cuándo elegirlo en el examen |
| :--- | :--- |
| **AWS KMS (Key Management Service)** | Servicio gestionado (multi-tenant), integrado nativamente con casi todo AWS (EBS, S3, RDS, DynamoDB, Secrets Manager).<br/>• **AWS Managed Keys (`aws/ebs`, `aws/s3`):** gratis, rotan automáticamente cada **1 año**, no podés editar la Key Policy ni usarlas cross-account.<br/>• **Customer Managed Keys (CMK):** cuestan USD 1/mes, controlás la Key Policy, sirven para **cross-account**, la rotación automática es opcional (cada **1 año**; o podés hacer rotación bajo demanda).<br/>• **Imported Key Material:** traés tu propio material criptográfico a KMS, pero **no soporta rotación automática** (tenés que rotarla manualmente). |
| **AWS CloudHSM** | Hardware criptográfico físico **dedicado a un solo cliente (*single-tenant*)** dentro de tu VPC, validado con **FIPS 140-2 / 140-3 Nivel 3**, donde **AWS no tiene acceso alguno a las claves**. Elegilo cuando el enunciado mencione: *"hardware dedicado single-tenant"*, *"control exclusivo de claves bajo estándar FIPS 140-2 Nivel 3"* o *"aceleración criptográfica PKCS#11 / JCE / CNG o descarga SSL/TLS"*. |

> **🔄 Cómo cifrar un volumen EBS o una base de datos RDS que YA existe sin cifrar (¡Clásico de examen!):**
> No podés activar un botón "Cifrar" sobre un volumen EBS o instancia RDS en caliente que fue creada sin cifrado. El procedimiento correcto siempre pasa por un **Snapshot**:
> 1. Crear un **Snapshot** del volumen EBS o de la base de datos RDS sin cifrar.
> 2. **Copiar el Snapshot** (`Copy Snapshot`) y marcar la casilla **Encrypt this snapshot** eligiendo la clave KMS (para EBS incluso podés cifrar directamente al restaurar el volumen desde el snapshot original).
> 3. **Crear el nuevo volumen EBS o restaurar la nueva instancia RDS** a partir del snapshot cifrado y reemplazar el recurso original.
> *(Tip Pro: En la configuración regional de EC2 podés activar **"Always encrypt new EBS volumes"** por defecto para que nadie vuelva a crear un volumen sin cifrar).*

### 3.4 Gestión de Secretos y Certificados: Secrets Manager vs. Parameter Store vs. ACM

| Servicio | Características clave de examen (`SAA-C03`) |
| :--- | :--- |
| **AWS Secrets Manager** | • Diseñado específicamente para credenciales, contraseñas de BD y API keys.<br/>• **Rotación automática de credenciales** lista para usar (integración nativa con **Amazon RDS, Aurora, Redshift y DocumentDB** usando una función Lambda provista por AWS).<br/>• Soporta **replicación de secretos en múltiples Regiones** (ideal para DR multi-región).<br/>• Tiene costo por secreto almacenado (USD 0.40/mes) y por llamadas API. |
| **SSM Parameter Store** | • Almacena parámetros de configuración (texto plano), listas o secretos cifrados con KMS (`SecureString`) en una **jerarquía de rutas** (ej. `/prod/billing-app/db-string`).<br/>• **Standard Tier es GRATIS** (hasta 10.000 parámetros de hasta 4 KB).<br/>• **NO incluye rotación automática nativa** (para rotar habría que programar manualmente EventBridge + Lambda; si el examen pide rotación automática con RDS y menor esfuerzo operativo → siempre es **Secrets Manager**). |
| **AWS Certificate Manager (ACM)** | • Crea y **renueva automáticamente** certificados SSL/TLS públicos de forma gratuita para integrarlos con **`ALB`, `NLB`, `CloudFront`, `API Gateway` y `Elastic Beanstalk`**.<br/>• **⚠️ Regla de oro para CloudFront:** para asociar un certificado de ACM a una distribución de **Amazon CloudFront**, el certificado **DEBE estar creado en la región `us-east-1` (N. Virginia)**, sin importar en qué región estén tus servidores origen.<br/>• No podés exportar el archivo de clave privada de un certificado público gratuito de ACM para instalarlo manualmente dentro del disco de una instancia EC2 común (en su lugar, ponés un **ALB** delante de la EC2 con el certificado en ACM). |

---

## 4. Cazador de Palabras Clave del Dominio 1 (SAA-C03)

| Si el enunciado del examen menciona... | La solución arquitectónica correcta es... |
| :--- | :--- |
| *"Credenciales de base de datos RDS que deben rotar automáticamente cada 30 días"* | **`AWS Secrets Manager`** (integración nativa de rotación con RDS/Aurora). |
| *"Guardar parámetros de configuración jerárquicos y secretos simples sin costo adicional"* | **`AWS Systems Manager Parameter Store`** (Standard tier con `SecureString` + KMS). |
| *"Conectarse por consola/shell a instancias EC2 en subredes privadas sin abrir el puerto 22 ni usar Bastion Host"* | **`AWS Systems Manager Session Manager`** + Rol IAM `AmazonSSMManagedInstanceCore`. |
| *"Instancias EC2 en subred privada deben acceder a S3 o DynamoDB sin pasar por Internet ni pagar NAT Gateway"* | **`VPC Gateway Endpoint`** (gratis, se configura en la Route Table). |
| *"Instancias privadas deben acceder a SQS / KMS / Secrets Manager / ECR sin salir a Internet"* | **`VPC Interface Endpoint (AWS PrivateLink)`** (crea una ENI privada en la subred). |
| *"Exponer un servicio propio a decenas de VPCs de otras cuentas aunque tengan rangos de IP (CIDR) superpuestos"* | **`Network Load Balancer (NLB)` + `VPC Endpoint Service (AWS PrivateLink)`**. |
| *"Servir archivos de un bucket S3 privado a través de CloudFront sin hacer público el bucket"* | **`Origin Access Control (OAC)`** en CloudFront + S3 Bucket Policy que permita solo a CloudFront. |
| *"Permitir que usuarios suban o descarguen archivos pesados directamente a un bucket S3 privado por 15 minutos"* | **`S3 Presigned URL` (URL Prefirmada)** generada por el backend. |
| *"Dar acceso temporal a UN archivo premium en CloudFront vs. a MÚLTIPLES archivos (ej. streaming de video)"* | 1 archivo = **`CloudFront Signed URL`** · Múltiples archivos = **`CloudFront Signed Cookies`**. |
| *"Reducir costos y evitar throttling de KMS cuando millones de objetos en S3 usan SSE-KMS"* | Activar **`S3 Bucket Keys`**. |
| *"Cifrado en S3 donde la empresa exige guardar las claves fuera de AWS pero que S3 haga el cifrado"* | **`SSE-C`** (Server-Side Encryption with Customer-Provided Keys). |
| *"Evitar que nadie, ni siquiera el usuario Root, pueda borrar archivos en S3 durante 7 años por ley"* | **`S3 Object Lock`** en **`Compliance Mode`** (con S3 Versioning habilitado). |
| *"Bloquear una retención en S3 de forma indefinida mientras dura una investigación judicial"* | **`S3 Object Lock` — `Legal Hold`**. |
| *"Asegurar que las instancias EC2 solo reciban tráfico desde el ALB y la BD RDS solo desde las EC2"* | **Encadenamiento de Security Groups (*SG Referencing*)**: usar el ID del SG anterior como origen. |
| *"Bloquear explícitamente 3 direcciones IP específicas que atacan una instancia en la subred"* | Regla **`DENY` en la `Network ACL (NACL)`** (o `AWS WAF` si pasa por ALB/CloudFront/API Gateway). |
| *"Proteger una API o web en ALB/CloudFront contra SQLi, XSS y limitar peticiones por IP (fuerza bruta)"* | **`AWS WAF`** con *Managed Rules* y una **Rate-Based Rule**. |
| *"Filtrar el tráfico saliente de toda la VPC para que las instancias solo puedan conectarse a dominios (FQDN) aprobados"* | **`AWS Network Firewall`** (o *Route 53 Resolver DNS Firewall* para bloqueo a nivel DNS). |
| *"Impedir que cualquier cuenta miembro de una OU cree recursos en regiones no autorizadas"* | **`Service Control Policy (SCP)`** en **`AWS Organizations`**. |
| *"Establecer una relación de confianza (Forest Trust) con el Active Directory on-premises para usar RDS SQL Server"* | **`AWS Directory Service — AWS Managed Microsoft AD`**. |
| *"Autenticar con el Active Directory on-premises sin almacenar ningún dato de directorio en la nube"* | **`AWS Directory Service — AD Connector`**. |
| *"Dar acceso a una empresa tercera para que audite nuestra cuenta evitando el problema del diputado confuso"* | **`Cross-Account IAM Role`** con condición **`sts:ExternalId`** en la Trust Policy. |
| *"Detectar automáticamente archivos con datos personales (PII) en S3 y alertar"* | **`Amazon Macie`** integrado con **`Amazon EventBridge`** + **`Amazon SNS`**. |
| *"Detectar actividad maliciosa en logs de VPC/CloudTrail/DNS con ML y aislar el recurso automáticamente"* | **`Amazon GuardDuty`** → **`Amazon EventBridge`** → **`AWS Lambda`**. |
| *"Hardware dedicado single-tenant FIPS 140-2/3 Nivel 3 donde AWS no tiene acceso a las claves"* | **`AWS CloudHSM`**. |
| *"Control total del material de clave en CloudHSM pero integrado con KMS y auditable fuera de CloudTrail"* | **`AWS KMS Custom Key Store` respaldado por `AWS CloudHSM`**. |
| *"Certificado SSL/TLS con renovación automática para asociar a una distribución de CloudFront"* | **`AWS Certificate Manager (ACM)`** creado obligatoriamente en la región **`us-east-1`**. |
| *"Certificado SSL/TLS para un API Gateway Regional en `us-east-2` con dominio personalizado"* | **`AWS Certificate Manager (ACM)`** en la **misma región (`us-east-2`)** + registro `Alias` en Route 53. |
| *"Un solo ALB atendiendo múltiples dominios distintos con HTTPS sin reprovisionar el certificado"* | **Vincular múltiples certificados SSL al mismo listener del ALB usando `SNI` (*Server Name Indication*)**. |
| *"Cifrar secretos y credenciales almacenados en el almacén clave-valor `etcd` de Amazon EKS"* | **Habilitar el cifrado de secretos en `etcd` usando una clave de `AWS KMS`**. |
| *"Exigir contraseña antes de ejecutar comandos (`MULTI EXEC`) en Amazon ElastiCache for Redis"* | **Habilitar `Redis AUTH` (`--auth-token`) y cifrado en tránsito (`--transit-encryption-enabled`)**. |
| *"Autenticar instancias EC2 contra RDS MySQL/PostgreSQL mediante un token temporal (15 min) sin contraseñas"* | **`IAM DB Authentication`** (autenticación de base de datos con IAM). |
| *"Establecer conexión SSL desde instancias EC2 hacia RDS"* | **Descargar el certificado raíz (CA) de Amazon RDS e importarlo en las instancias EC2**. |
| *"Obligar a que todos los objetos subidos a S3 estén cifrados y pertenezcan al dueño del bucket (cross-account)"* | **S3 Bucket Policy exigiendo el encabezado `x-amz-server-side-encryption` y el ACL `bucket-owner-full-control`**. |
| *"Comunicación saliente sobre IPv6 desde subred privada hacia Internet bloqueando conexiones entrantes"* | **`Egress-Only Internet Gateway`** (+ `AWS Network Firewall` si pide inspección de tráfico). |
| *"Permitir que equipos desplieguen productos/plantillas preaprobadas sin darles permisos amplios de IAM"* | **`AWS Service Catalog`** (portafolios de productos). |
| *"Gobernar y compartir un Data Lake en S3 entre múltiples cuentas sin duplicar datos"* | **`AWS Lake Formation`** con control de acceso basado en etiquetas (**`LF-TBAC`**) y permiso `lakeformation:GetDataAccess`. |
| *"Registrar IP de origen, puerto y protocolo del tráfico de red que llega a un Elastic Load Balancer"* | **Crear un `VPC Flow Log` para cada interfaz de red (`ENI`) vinculada al ELB**. |
| *"Descargar informes regulatorios SOC, PCI-DSS, ISO o acuerdos BAA de HIPAA"* | **`AWS Artifact`**. |
