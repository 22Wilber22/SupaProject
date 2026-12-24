import { RUTAS_LEGALES } from './enlaces'
import { CorreoContacto, PaginaLegal } from './PaginaLegal'
import { PAIS_ACTUAL } from './paises'

export function EliminarCuenta() {
  return (
    <PaginaLegal
      titulo="Eliminar tu cuenta"
      resumen="Podés borrar tu cuenta de ¿Cuánto Falta? desde la app, sin pedirle permiso a nadie."
    >
      <section>
        <h2>Desde la app</h2>
        <ol>
          <li>
            <a href="/">Abrí la app</a> y tocá «Soy motorista».
          </li>
          <li>Entrá con tu correo y contraseña.</li>
          <li>Abajo de todo, tocá «Eliminar mi cuenta».</li>
          <li>Escribí tu contraseña y confirmá.</li>
        </ol>
      </section>

      <section>
        <h2>Si no podés entrar</h2>
        <p>
          Escribí a <CorreoContacto /> desde el correo de tu cuenta con el asunto «Eliminar mi
          cuenta». Respondemos en {PAIS_ACTUAL.plazos.respuesta}.
        </p>
      </section>

      <section>
        <h2>Qué se borra</h2>
        <ul>
          <li>Tu correo, tu contraseña y tu nombre.</li>
          <li>Todos los recorridos que grabaste.</li>
          <li>La última posición de tu bus.</li>
          <li>El registro de que aceptaste compartir tu ubicación.</li>
        </ul>
        <p>Se borra en el momento y no se puede deshacer.</p>
      </section>

      <section>
        <h2>Qué se queda</h2>
        <ul>
          <li>El bus, la ruta y las paradas, que no dicen quién manejaba.</li>
          <li>
            Los registros técnicos de nuestros proveedores, por el tiempo que ellos los guarden. Más
            en el <a href={RUTAS_LEGALES.privacidad}>aviso de privacidad</a>.
          </li>
        </ul>
      </section>

      <section>
        <h2>Si sos pasajero</h2>
        <p>No tenés cuenta que borrar. Tus favoritas están en tu celular: se borran en Perfil.</p>
      </section>
    </PaginaLegal>
  )
}
