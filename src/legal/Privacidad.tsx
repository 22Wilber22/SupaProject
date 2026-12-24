import { RUTAS_LEGALES } from './enlaces'
import { CorreoContacto, Dato, PaginaLegal } from './PaginaLegal'
import { PAIS_ACTUAL } from './paises'
import { RESPONSABLE } from './responsable'

export function Privacidad() {
  const pais = PAIS_ACTUAL
  return (
    <PaginaLegal
      titulo="Aviso de privacidad"
      resumen="Si sos pasajero, no guardamos tu ubicación ni te pedimos cuenta. Si sos motorista, guardamos tu cuenta y la ubicación que compartís, y podés borrarlas."
    >
      <section>
        <h2>Quién responde por tus datos</h2>
        <ul>
          <li>
            <strong>Responsable:</strong> <Dato valor={RESPONSABLE.nombre} falta="nombre del responsable" />
          </li>
          <li>
            <strong>Dirección:</strong> <Dato valor={RESPONSABLE.domicilio} falta="dirección del responsable" />
          </li>
          <li>
            <strong>Correo:</strong> <CorreoContacto />
          </li>
        </ul>
      </section>

      <section>
        <h2>Si sos pasajero</h2>
        <ul>
          <li>
            <strong>Ubicación:</strong> si das permiso, tu celular la usa para buscar tu parada más
            cercana. No nos llega ni se guarda.
          </li>
          <li>
            <strong>Favoritas:</strong> quedan en tu celular. Las borrás en Perfil.
          </li>
          <li>
            <strong>Parada y destino elegidos:</strong> quedan en la pestaña abierta y se van al
            cerrarla.
          </li>
          <li>
            <strong>Lo que buscás en el mapa:</strong> el texto va a OpenStreetMap para encontrar el
            lugar. No escribás ahí datos personales.
          </li>
        </ul>
      </section>

      <section>
        <h2>Si sos motorista</h2>
        <ul>
          <li>
            <strong>Cuenta:</strong> correo, contraseña cifrada (no la podemos leer), el nombre que
            se te puso en la app y el bus asignado. Sirven para que solo vos compartás la posición
            de ese bus.
          </li>
          <li>
            <strong>Posición en vivo:</strong> mientras compartís, cualquier persona que use la app
            ve dónde va el bus, sin tu nombre. Al detener, la última posición queda guardada hasta
            tu próximo viaje.
          </li>
          <li>
            <strong>Recorrido:</strong> mientras compartís con GPS guardamos cada pocos segundos
            latitud, longitud, precisión, velocidad, hora y la cuenta que lo envió. Sirve para
            ubicar las paradas reales de la ruta. No se muestra en la app: solo lo ve quien la opera.
          </li>
          <li>
            <strong>Tu permiso:</strong> la fecha en que aceptaste compartir tu ubicación.
          </li>
        </ul>
        <p>
          No pedimos datos sensibles, como salud, religión o política. Si la app no está
          compartiendo, no lee tu ubicación.
        </p>
      </section>

      <section>
        <h2>Con qué base los usamos</h2>
        <p>
          La ubicación del motorista, solo con su permiso expreso, que pedimos antes del primer
          viaje y se puede retirar. Los datos de la cuenta, porque sin ellos no podemos darle el
          servicio. Aplica la <a href={pais.ley.url}>{pais.ley.nombre}</a> de {pais.nombre} (
          {pais.ley.referencia}).
        </p>
        <p>No vendemos datos, no mostramos anuncios y no usamos herramientas de seguimiento.</p>
      </section>

      <section>
        <h2>Quién más los procesa</h2>
        <ul>
          <li>
            <strong>Supabase</strong> guarda la base de datos y las cuentas, en Estados Unidos
            (Virginia). <a href="https://supabase.com/privacy">Su aviso</a>, privacy@supabase.com.
          </li>
          <li>
            <strong>Vercel</strong> entrega la página, desde Estados Unidos y otros países.{' '}
            <a href="https://vercel.com/legal/privacy-notice">Su aviso</a>, privacy@vercel.com.
          </li>
          <li>
            <strong>Fundación OpenStreetMap</strong> da los mapas y la búsqueda de lugares. Tu
            celular se los pide directo, así que puede ver qué zona mirás y qué buscás.{' '}
            <a href="https://osmfoundation.org/wiki/Privacy_Policy">Su aviso</a>, privacy@osmfoundation.org.
          </li>
        </ul>
        <p>
          Como en cualquier página, estos servicios reciben tu dirección IP y el tipo de navegador,
          y pueden guardarlos un tiempo en sus registros técnicos. Los datos del motorista salen de{' '}
          {pais.nombre} para guardarse en Supabase; eso es parte del permiso que pedimos.
        </p>
      </section>

      <section>
        <h2>Cuánto tiempo los guardamos</h2>
        <ul>
          <li>
            <strong>Cuenta y permiso:</strong> hasta que los borrés.
          </li>
          <li>
            <strong>Recorrido:</strong>{' '}
            <Dato valor={RESPONSABLE.diasRecorrido} falta="cuántos" /> días, o menos si borrás tu
            cuenta. Después se borra solo.
          </li>
          <li>
            <strong>Última posición:</strong> hasta el próximo viaje del bus o hasta que borrés tu
            cuenta.
          </li>
        </ul>
        <p>
          Las paradas que ya se ubicaron con un recorrido se quedan en el mapa, porque no dicen
          quién manejaba.
        </p>
      </section>

      <section>
        <h2>Cookies</h2>
        <p>
          La app no usa cookies. Guarda en tu celular las favoritas y, si sos motorista, tu sesión
          abierta.
        </p>
      </section>

      <section>
        <h2>Tus derechos</h2>
        <ul>
          {pais.derechos.map((d) => (
            <li key={d.nombre}>
              <strong>{d.nombre}:</strong> {d.explicacion}
            </li>
          ))}
        </ul>
        <p>
          Escribí a <CorreoContacto /> desde el correo de tu cuenta y decí qué necesitás. Es
          gratis. Respondemos en {pais.plazos.respuesta}. Si no quedás conforme, podés reclamar ante{' '}
          {pais.autoridad}.
        </p>
      </section>

      <section>
        <h2>Retirar tu permiso o borrar tu cuenta</h2>
        <p>
          En la app, dentro de «Soy motorista», tocá «Retirar permiso de ubicación»: deja de
          compartir en el momento. Si lo pedís por correo, lo hacemos en {pais.plazos.revocacion}.
          Para borrar todo, mirá <a href={RUTAS_LEGALES.eliminarCuenta}>cómo eliminar tu cuenta</a>.
        </p>
      </section>

      <section>
        <h2>Menores de edad</h2>
        <p>
          Las cuentas son solo para motoristas mayores de edad. Un menor puede consultar los micros
          sin cuenta. Si creés que tenemos datos de un menor, escribinos y los borramos.
        </p>
      </section>

      <section>
        <h2>Seguridad</h2>
        <p>
          La conexión va cifrada y cada motorista solo puede enviar datos de su bus. Si alguien
          accediera a tus datos sin permiso, te avisamos a vos y a la autoridad en un máximo de{' '}
          {pais.plazos.avisoIncidente} desde que lo sepamos.
        </p>
      </section>

      <section>
        <h2>Cambios a este aviso</h2>
        <p>
          Publicamos la versión nueva en esta página con su fecha. Si cambia lo que hacemos con la
          ubicación del motorista, la app vuelve a pedirle permiso antes de compartir.
        </p>
      </section>
    </PaginaLegal>
  )
}
