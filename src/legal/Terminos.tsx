import { RUTAS_LEGALES } from './enlaces'
import { CorreoContacto, Dato, PaginaLegal } from './PaginaLegal'
import { PAIS_ACTUAL } from './paises'
import { RESPONSABLE } from './responsable'

export function Terminos() {
  const pais = PAIS_ACTUAL
  return (
    <PaginaLegal
      titulo="Términos de uso"
      resumen="Al usar ¿Cuánto Falta? aceptás estas reglas. Si no estás de acuerdo, no uses la app."
    >
      <section>
        <h2>Qué es la app</h2>
        <p>
          ¿Cuánto Falta? muestra dónde va un micro y calcula cuánto falta para que llegue a tu
          parada, con la ubicación que comparte el motorista desde su celular. La opera{' '}
          <Dato valor={RESPONSABLE.nombre} falta="nombre del responsable" /> en {pais.nombre}. Hoy
          es gratis.
        </p>
      </section>

      <section>
        <h2>Los tiempos son estimados</h2>
        <ul>
          <li>
            El tiempo de llegada es un cálculo. Puede fallar por el tráfico, la señal, el GPS o
            porque el motorista dejó de compartir.
          </li>
          <li>
            Las paradas, las rutas y las indicaciones para caminar son aproximadas. Hay rutas y
            recorridos de prueba; cuando la posición es simulada, la app lo dice.
          </li>
          <li>No dependas solo de la app si tenés que llegar a una hora exacta o es una emergencia.</li>
        </ul>
      </section>

      <section>
        <h2>No es un servicio oficial</h2>
        <p>
          La app no pertenece ni representa a {pais.autoridadTransporte}, a otra institución
          pública ni a las empresas de buses. No maneja los buses, ni fija sus rutas, horarios o
          precios.
        </p>
      </section>

      <section>
        <h2>Si sos pasajero</h2>
        <p>No necesitás cuenta. Fijate en la calle antes que en el celular, sobre todo al cruzar.</p>
      </section>

      <section>
        <h2>Si sos motorista</h2>
        <ul>
          <li>La cuenta te la crea quien opera la app. Es personal y tenés que ser mayor de edad.</li>
          <li>No compartás tu contraseña. Si creés que alguien la sabe, avisanos.</li>
          <li>
            Compartir tu ubicación es decisión tuya. Hacelo solo durante el viaje y tocá «Detener»
            al terminar.
          </li>
          <li>Prepará la app con el bus detenido. No uses el celular mientras manejás.</li>
          <li>No envíes posiciones falsas ni compartás desde un bus que no es el tuyo.</li>
          <li>
            Podés borrar tu cuenta cuando querás:{' '}
            <a href={RUTAS_LEGALES.eliminarCuenta}>cómo eliminar tu cuenta</a>.
          </li>
        </ul>
      </section>

      <section>
        <h2>Lo que no se vale</h2>
        <ul>
          <li>Usar la app para seguir, acosar o hacerle daño a alguien.</li>
          <li>Entrar a cuentas o datos ajenos, o intentar botar o saturar el servicio.</li>
          <li>Copiar en masa las posiciones de los micros sin permiso.</li>
        </ul>
        <p>Si pasa algo de esto, podemos cerrar la cuenta o bloquear el acceso.</p>
      </section>

      <section>
        <h2>Responsabilidad</h2>
        <p>
          Ponemos cuidado en que la app funcione, pero no garantizamos que esté siempre disponible
          ni que los datos sean exactos. Hasta donde la ley lo permite, no respondemos por buses
          perdidos, atrasos o gastos por haber confiado en un tiempo estimado. Nada de esto te
          quita los derechos que te da la ley.
        </p>
      </section>

      <section>
        <h2>Mapas</h2>
        <p>
          Los mapas y la búsqueda de lugares usan datos de{' '}
          <a href="https://www.openstreetmap.org/copyright">© colaboradores de OpenStreetMap</a>.
        </p>
      </section>

      <section>
        <h2>Tus datos</h2>
        <p>
          Qué guardamos y para qué está en el <a href={RUTAS_LEGALES.privacidad}>aviso de privacidad</a>.
        </p>
      </section>

      <section>
        <h2>Cambios y ley que aplica</h2>
        <p>
          Si cambiamos estos términos, publicamos la versión nueva en esta página con su fecha. Se
          aplican las leyes de {pais.nombre}.
        </p>
      </section>

      <section>
        <h2>Contacto</h2>
        <p>
          Escribinos a <CorreoContacto />.
        </p>
      </section>
    </PaginaLegal>
  )
}
