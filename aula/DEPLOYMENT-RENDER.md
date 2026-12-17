# Despliegue de Bustraker en Render

La aplicacion utiliza el balanceador administrado de Render; no necesita Traefik para el dominio `onrender.com`.
El modo gratuito puede operar con una sola instancia y almacenamiento en memoria. Ese modo no comparte sesiones,
reportes GPS recientes, presencia ni limites de autenticacion entre instancias y esos datos se pierden cuando la
instancia se reinicia. Redis se conserva como opcion para activar el estado compartido al escalar.

1. Para el modo gratuito, deja `REDIS_ENABLED=false` (valor predeterminado) y no configures `REDIS_URL`.
   Cuando haya un recurso Redis disponible, configura `REDIS_ENABLED=true` y `REDIS_URL` con su URL interna.
2. Despliega `ModelosRepo` como un servicio **Private Service** de Python en la misma region. Usa como directorio
   raiz `ModelosRepo`, comando de compilacion `pip install -r requirements.txt` y comando de inicio
   `uvicorn api.main:app --host 0.0.0.0 --port $PORT`. No expongas el API de modelos como servicio publico.
   Esta integracion es opcional: sin `MODELS_API_TOKEN`, la aplicacion principal arranca y las predicciones
   responden con servicio no disponible hasta configurar el API.
3. Genera un token aleatorio nuevo y configura el mismo valor como secreto `MODELS_API_TOKEN` en el servicio
   privado de modelos y en el servicio web. No lo guardes en Git ni lo compartas por chat. En el servicio web, configura
   `MODELS_API_BASE_URL` con la URL interna que Render muestra para el servicio privado de modelos.
4. Confirma que el perfil `prod` esta activo; el `Dockerfile` ya lo establece. Configura en Render estas variables
   obligatorias:
   - `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME` y `SPRING_DATASOURCE_PASSWORD`: conexion TiDB Cloud.
     Usa el endpoint y puerto `4000` del cluster y conserva `sslMode=VERIFY_IDENTITY` en la URL JDBC, por ejemplo
     `jdbc:mysql://<host-del-cluster>:4000/<base>?sslMode=VERIFY_IDENTITY`.
   - `JWT_SECRET`: secreto aleatorio, privado y distinto por entorno.
   Las variables `MODELS_API_BASE_URL` y `MODELS_API_TOKEN` solo son necesarias al habilitar el servicio de modelos.
   `REDIS_URL` solo es necesaria cuando `REDIS_ENABLED=true`.
6. Flyway sigue deshabilitado y `ddl-auto` esta en `none`. Antes del primer despliegue, crea una copia restaurable
   de TiDB y ejecuta una sola vez `java -jar /app/app.jar --apply-production-maintenance` como proceso de
   mantenimiento con el perfil `prod` y las mismas variables de conexion. Ese comando no expone HTTP, aplica los
   scripts pendientes, sincroniza los datos iniciales y registra los pasos completados en
   `proaula_schema_migrations`. Debe terminar correctamente antes de iniciar la nueva version. En futuras versiones
   que incluyan migraciones, ejecuta de nuevo el comando; los pasos ya registrados se omiten. No configures la
   migracion como tarea normal de cada arranque ni ejecutes dos comandos de mantenimiento en paralelo. El usuario
   usado por este comando requiere permisos DDL; el usuario de ejecucion normal solo necesita los permisos de la
   aplicacion.
7. El seeder de rutas de referencia TPC se ejecuta solo en los perfiles `local` y `validation`; en produccion
   las rutas deben administrarse desde la aplicacion o mediante un cambio de datos revisado, no al arrancar.
8. Configura el health check del servicio web como `/actuator/health` y el del servicio de modelos como `/health`.
   Despues del despliegue, comprueba los logs. Activa Redis y escala las instancias solo cuando Redis, TiDB Cloud
   y el servicio de modelos esten saludables.

En desarrollo y pruebas se conserva el almacenamiento en memoria y no se requiere Redis.
Para usar predicciones en Render, configura `MODELS_API_BASE_URL` con una URL HTTPS del servicio de modelos y el
mismo `MODELS_API_TOKEN` en los procesos Java y Python. El perfil `prod` puede arrancar sin el servicio de modelos si `MODELS_API_BASE_URL` no esta configurada.
Si se configura, debe usar HTTPS; una URL HTTP no se acepta en produccion.
En desarrollo local, `http://localhost:8000` es el valor predeterminado.
Las cuentas de prueba locales estan desactivadas por defecto. Para habilitarlas, configura
`DEMO_ACCOUNTS_ENABLED=true` y proporciona `DEMO_USER_PASSWORD`, `DEMO_ADMIN_PASSWORD` y `DEMO_ADMIN_CODE`
con valores seguros; la aplicacion no registra estas credenciales en los logs.
El servicio web no arranca en perfil `prod` si faltan las variables de TiDB o el secreto JWT. Los proveedores OAuth
y el envio de correo tambien requieren sus propias credenciales si se habilitan. No guardes ninguna de estas
variables en Git.
