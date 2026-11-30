# Backend

## Sorteos Express programados

En producción, Vercel ejecuta `/cron/sorteos-express` cada minuto para activar los sorteos vencidos, elegir sus ganadores y dejarlos disponibles en la lista pública. Configura `CRON_SECRET` como variable de entorno en Vercel para autenticar esa tarea y vuelve a desplegar.

La ejecución cada minuto requiere Vercel Pro o Enterprise. En el plan Hobby los cron jobs solo pueden ejecutarse una vez al día, por lo que no garantizan la hora programada.
