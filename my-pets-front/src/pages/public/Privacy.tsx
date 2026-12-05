import { Link } from 'react-router-dom'
import { LegalLayout, Fill } from '../../components/LegalLayout'
import type { LegalSection } from '../../components/LegalLayout'
import { LEGAL } from '../../lib/legal'

const contact = <Fill value={LEGAL.email} label="email de contacto" />

const sections: LegalSection[] = [
  {
    id: 'responsable',
    title: 'Quién es responsable de tus datos',
    body: (
      <>
        <p>
          El responsable de la base de datos y del tratamiento de tus datos personales es <Fill value={LEGAL.owner} label="nombre o razón social" />
          {LEGAL.taxId && <> (CUIT {LEGAL.taxId})</>}, con domicilio en {LEGAL.city}. Podés contactarnos en {contact}.
        </p>
        <p>
          Tratamos tus datos de acuerdo con la Ley N° 25.326 de Protección de los Datos Personales, su decreto reglamentario y las normas de la Agencia de Acceso a la Información Pública (AAIP).
        </p>
      </>
    ),
  },
  {
    id: 'datos',
    title: 'Qué datos recopilamos',
    body: (
      <>
        <p>Solo guardamos lo que vos cargás o lo que es necesario para que el servicio funcione:</p>
        <ul>
          <li><strong>Datos de tu cuenta:</strong> nombre, apellido, email y contraseña (guardada cifrada, nunca en texto plano). De forma opcional: teléfono, dirección y los contactos de tu veterinaria y guardia de emergencias.</li>
          <li><strong>Datos de tus mascotas:</strong> nombre, especie, raza, sexo, fecha de nacimiento, peso, castración, necesidades especiales y fotos.</li>
          <li><strong>Información de salud de tus mascotas:</strong> vacunas, desparasitaciones, historial médico, historial de peso, medicación y tratamientos, y los archivos que adjuntes (estudios, análisis, recetas). Estos archivos pueden incluir datos tuyos o de tu veterinaria si figuran en el documento.</li>
          <li><strong>Datos de tu suscripción y preferencias:</strong> plan, fechas de la prueba y del plan, y si querés recibir recordatorios por email.</li>
          <li><strong>Registro de tu consentimiento:</strong> la fecha en que aceptaste estos Términos y esta Política, y qué versión aceptaste.</li>
          <li><strong>Datos técnicos:</strong> la dirección IP desde la que te conectás, que usamos para limitar intentos de acceso y prevenir abusos, y los registros técnicos que genera nuestro proveedor de hosting.</li>
        </ul>
        <p>No usamos herramientas de publicidad ni de seguimiento de terceros.</p>
      </>
    ),
  },
  {
    id: 'finalidad',
    title: 'Para qué usamos tus datos',
    body: (
      <ul>
        <li>Crear y administrar tu cuenta, y verificar tu email.</li>
        <li>Guardar y mostrarte la información de tus mascotas.</li>
        <li>Mostrar la placa pública de cada mascota a quien escanee su código QR (ver el punto siguiente).</li>
        <li>Mostrar la información de una mascota a las personas con las que vos decidas compartirla (ver “Compartir una mascota”).</li>
        <li>Enviarte emails necesarios para el servicio: códigos de verificación y recuperación de contraseña y, si los tenés activados, recordatorios de vencimientos.</li>
        <li>Si las activás en un dispositivo, mandarte notificaciones (escaneos de la placa, tomas de tratamientos, vencimientos y turnos). Para eso guardamos la dirección de notificaciones que nos da tu navegador y el tipo de navegador. Podés desactivarlas cuando quieras desde Configuración, y al cerrar sesión ese dispositivo deja de recibirlas.</li>
        <li>Gestionar tu prueba gratis y tu plan.</li>
        <li>Proteger el servicio: prevenir accesos no autorizados, fraudes y abusos.</li>
      </ul>
    ),
  },
  {
    id: 'placa',
    title: 'Qué se ve en la placa QR pública',
    body: (
      <>
        <p>
          La placa de cada mascota es una página <strong>pública</strong>: cualquier persona que escanee el código QR o tenga el link puede verla, sin necesidad de una cuenta. No la indexamos en buscadores.
        </p>
        <ul>
          <li><strong>Siempre se muestran:</strong> el nombre, la foto, la raza, el sexo y las necesidades especiales de la mascota, y tu nombre.</li>
          <li><strong>Tu email</strong> se muestra salvo que lo ocultes en la sección Placa QR.</li>
          <li><strong>Tu teléfono</strong> se muestra solo si lo habilitás, o mientras esté activado el <strong>modo mascota perdida</strong>.</li>
          <li><strong>Tu dirección</strong>, el <strong>segundo contacto</strong> que cargues (nombre y teléfono), el <strong>mensaje</strong> que escribas y la <strong>veterinaria vinculada</strong> se muestran solo si los cargás o habilitás.</li>
          <li>Si activás el modo mascota perdida, también se muestran la fecha, el mensaje y la recompensa que escribas.</li>
        </ul>
        <p>El historial médico, las vacunas, la medicación y los archivos adjuntos <strong>nunca</strong> se muestran en la placa.</p>
        <p>
          <strong>Escaneos y avisos:</strong> cuando alguien que no es de tu familia abre la placa, guardamos la fecha y la hora y si la mascota estaba en modo perdida, y te avisamos en la aplicación y por email. No guardamos la dirección IP ni otros datos de esa persona. Si quien la encuentra toca “Compartir dónde estoy”, el navegador le pide permiso y guardamos su ubicación aproximada; si te deja un mensaje, guardamos el texto y el nombre y teléfono que elija dejar. Esos datos los ve solo tu familia en PetHealth, y los cede quien encontró a la mascota para que puedas recuperarla. La página se lo explica antes de que los mande.
        </p>
      </>
    ),
  },
  {
    id: 'compartir',
    title: 'Compartir una mascota',
    body: (
      <>
        <p>Desde el perfil de una mascota podés compartirla. Solo pasa si vos creás el link, y lo podés revocar cuando quieras.</p>
        <ul>
          <li>
            <strong>Con tu familia:</strong> creás un link de invitación de un solo uso, que vence a los 7 días. Quien lo acepta con su cuenta ve toda la información de la mascota (vacunas, historial, medicación, peso y archivos) y puede cargar y editar registros. No ve tu teléfono ni tu dirección, no puede borrar la mascota y no puede compartirla. Ves su nombre y su email, y podés quitarle el acceso en cualquier momento; también puede dejar de verla por su cuenta.
          </li>
          <li>
            <strong>Con tu veterinaria, con un código:</strong> si tu veterinaria usa PetHealth, podés generar en Mi Perfil un código de un solo uso que vence a los 30 minutos. Con ese código, la veterinaria carga en su sistema tu nombre, teléfono, email y dirección, y los datos básicos de las mascotas que elija (nombre, especie, raza, sexo, nacimiento, castración y peso). Desde ese momento, la veterinaria es responsable de esa copia de los datos, como se explica en “Datos que cargan las veterinarias”. Además, mientras la mascota siga vinculada, el equipo de la veterinaria puede ver su ficha de salud tal como la cargás vos (notas de salud, vacunas, desparasitaciones, medicación, peso, historial y estudios adjuntos), sin poder modificarla. A su vez, la veterinaria suma a la libreta de tu mascota las vacunas y desparasitaciones que le aplique, y las consultas que decida compartirte (con el motivo y las indicaciones para vos; las notas clínicas quedan en la veterinaria). Podés dejar de compartir cuando quieras desde “Compartir” en el perfil de la mascota: lo que ya recibiste queda en tu libreta.
          </li>
          <li>
            <strong>Con el veterinario:</strong> creás un link de solo lectura que vence a los 7 días. Cualquier persona que tenga ese link puede ver, sin crear una cuenta, la ficha de salud de la mascota con tu nombre, teléfono y email. Los archivos adjuntos no se muestran (solo sus nombres). Mandalo solo a quien corresponda; si se lo mandaste a otra persona por error, revocalo.
          </li>
          <li>
            <strong>Pasar la mascota a otra persona:</strong> creás un link de un solo uso que vence a los 7 días. Cuando la otra persona lo acepta con su cuenta, recibe la ficha completa de la mascota y deja de estar en la tuya. Al pasarla se cortan los accesos de tu familia, los links para el veterinario y el vínculo con veterinarias, y la placa deja de mostrar tus datos de contacto.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'refugios',
    title: 'Refugios y rescatistas',
    body: (
      <>
        <p>
          Si registrás un refugio, guardamos sus datos (nombre, tipo, ciudad, teléfono, email, Instagram, descripción, logo y, si los cargás, CUIT o personería) y una foto de respaldo para verificarlo. La foto se guarda como archivo privado: solo la ve quien revisa la verificación. Los animales del refugio quedan a nombre de quien lo administra, y los voluntarios que suma ven y cargan su ficha de salud.
        </p>
        <p>
          Cuando el refugio está verificado, su página de adopciones es <strong>pública</strong> y puede aparecer en buscadores: muestra los datos del refugio de arriba (salvo el CUIT y la foto de respaldo) y, de los animales que marca “En adopción” o “Reservado”, la foto, el nombre, la especie, la raza, el sexo, la edad, si está castrado y el texto que escriba. Nunca muestra su historial médico.
        </p>
        <p>
          Cuando una familia adopta, recibe la ficha completa del animal con un link de un solo uso. El refugio solo conserva el nombre del animal y la fecha de adopción, sin datos de la familia.
        </p>
      </>
    ),
  },
  {
    id: 'veterinarias',
    title: 'Datos que cargan las veterinarias',
    body: (
      <>
        <p>
          Si sos veterinario o veterinaria y registrás tu clínica, además guardamos los datos de la clínica (nombre, dirección, teléfono, email y logo), tu número de matrícula, el colegio o la provincia que la emite y una foto de tu carnet. La foto se guarda como archivo privado: solo la ve la persona que revisa la matrícula. Si subís tu firma para recetas y certificados, también se guarda como archivo privado y solo se muestra impresa en los documentos que firmás.
        </p>
        <p>
          Los datos de los clientes de una veterinaria (nombre, DNI, teléfono, email y dirección) y la historia clínica de sus pacientes los carga la veterinaria, que es la <strong>responsable</strong> de esos datos. PetHealth actúa como <strong>encargado del tratamiento</strong>: los guarda y procesa solo por cuenta de la veterinaria y para prestarle el servicio, y solo pueden verlos las personas de su equipo. Si sos cliente de una veterinaria y querés ejercer tus derechos sobre esos datos, dirigite a la veterinaria; si nos escribís a nosotros, le pasamos tu pedido.
        </p>
        <p>
          Las recetas y los certificados que firma una veterinaria llevan un código y un QR para verificarlos. Cualquier persona que tenga ese código (por ejemplo, una farmacia o una aerolínea a la que le mostrás el papel) puede ver el documento completo en PetHealth: los datos de la mascota, del responsable (nombre, DNI, teléfono y dirección, si la veterinaria los cargó), el contenido y quién lo firmó. El código es largo y aleatorio, así que no se puede adivinar.
        </p>
        <p>
          Cuando una veterinaria registra un cobro, guardamos el detalle (lo que se cobró, los importes, los medios de pago y quién lo registró) para su caja y sus reportes. Cada cobro tiene un recibo con un link de código largo y aleatorio que la veterinaria puede mandarte: quien tenga ese link ve el recibo con el nombre de la veterinaria, tu nombre y DNI (si lo cargó), el nombre de la mascota y el detalle del cobro.
        </p>
        <p>
          Los consentimientos informados (cirugía, anestesia, eutanasia, internación) guardan el texto tal como se firmó, el nombre, DNI y carácter de quien firma, la fecha y hora, y la firma hecha en pantalla o la foto del papel firmado. La firma y la foto se guardan como archivos privados: solo las ve el equipo de la veterinaria. Si la veterinaria importa sus clientes desde un Excel, esos datos quedan bajo su responsabilidad, igual que los que carga a mano.
        </p>
      </>
    ),
  },
  {
    id: 'terceros',
    title: 'Con quién compartimos tus datos',
    body: (
      <>
        <p><strong>No vendemos ni alquilamos tus datos.</strong> Para que el servicio funcione, usamos estos proveedores, que tratan los datos solo por cuenta nuestra:</p>
        <ul>
          <li><strong>Vercel:</strong> alojamiento de la aplicación.</li>
          <li><strong>Neon:</strong> base de datos.</li>
          <li><strong>Cloudinary:</strong> almacenamiento de fotos, archivos adjuntos y carnets de matrícula.</li>
          <li><strong>Resend:</strong> envío de emails.</li>
          <li><strong>El servicio de notificaciones de tu navegador</strong> (Google, Apple o Mozilla, según el que uses): entrega las notificaciones que activás. Reciben el texto de cada aviso, cifrado de extremo a extremo.</li>
        </ul>
        <p>
          Estos proveedores pueden almacenar los datos en servidores fuera de la Argentina, principalmente en los Estados Unidos. Al aceptar esta política, prestás tu consentimiento para esa transferencia internacional, que se hace con proveedores que aplican medidas de seguridad adecuadas.
        </p>
        <p>También podemos compartir datos si una autoridad competente lo exige por ley.</p>
      </>
    ),
  },
  {
    id: 'almacenamiento-local',
    title: 'Cookies y almacenamiento en tu navegador',
    body: (
      <p>
        No usamos cookies de publicidad ni de seguimiento. Guardamos en tu navegador (almacenamiento local) solo dos cosas: la sesión iniciada, para que no tengas que volver a ingresar en cada visita, y el tema que elegiste (claro u oscuro). Podés borrarlas cerrando sesión o limpiando los datos del sitio en tu navegador.
      </p>
    ),
  },
  {
    id: 'conservacion',
    title: 'Cuánto tiempo guardamos tus datos',
    body: (
      <>
        <p>
          Guardamos tus datos mientras tu cuenta esté activa. Si tu prueba o tu plan vencen, conservamos la información en modo de solo lectura para que no la pierdas si volvés.
        </p>
        <p>
          Cuando borrás una mascota se eliminan sus registros y archivos. Podés eliminar tu cuenta cuando quieras desde <strong>Configuración → Eliminar mi cuenta</strong>: se borran en el momento tu cuenta, tus mascotas con todos sus registros y archivos, y los accesos que hayas compartido. Solo conservamos los datos que debamos guardar por obligaciones legales (por ejemplo, registros de pagos).
        </p>
      </>
    ),
  },
  {
    id: 'derechos',
    title: 'Tus derechos',
    body: (
      <>
        <p>Como titular de los datos tenés derecho a:</p>
        <ul>
          <li><strong>Acceder</strong> a tus datos de forma gratuita, en intervalos no menores a seis meses, salvo que acredites un interés legítimo.</li>
          <li><strong>Rectificarlos y actualizarlos.</strong> La mayoría podés editarlos directamente desde tu perfil y desde la ficha de cada mascota.</li>
          <li><strong>Pedir su supresión,</strong> incluida la baja de tu cuenta, que también podés hacer vos mismo desde Configuración.</li>
        </ul>
        <p>
          Para ejercerlos, escribinos a {contact} desde el email de tu cuenta. Respondemos los pedidos de acceso dentro de los 10 días corridos y los de rectificación o supresión dentro de los 5 días hábiles, como establece la Ley 25.326.
        </p>
        <p className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-800 dark:bg-gray-900">
          LA AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.
        </p>
      </>
    ),
  },
  {
    id: 'seguridad',
    title: 'Cómo protegemos tus datos',
    body: (
      <p>
        Toda la comunicación viaja cifrada (HTTPS), las contraseñas se guardan cifradas, cada usuario solo puede ver y modificar sus propias mascotas y las que otra persona decidió compartirle, y limitamos los intentos de acceso para prevenir ataques. Ningún sistema es 100% invulnerable: si detectamos un incidente que afecte tus datos, te lo vamos a informar.
      </p>
    ),
  },
  {
    id: 'menores',
    title: 'Menores de edad',
    body: <p>PetHealth está dirigido a personas mayores de 18 años. No recopilamos a sabiendas datos de menores de edad.</p>,
  },
  {
    id: 'cambios',
    title: 'Cambios en esta política',
    body: (
      <p>
        Si cambiamos esta política de forma importante, te vamos a avisar por email o dentro de la aplicación antes de que el cambio entre en vigencia. La fecha de la última actualización figura al principio de esta página.
      </p>
    ),
  },
]

export function Privacy() {
  return (
    <LegalLayout
      title="Política de Privacidad"
      intro={
        <p>
          En PetHealth cuidamos los datos de tus mascotas y los tuyos. Esta política explica qué información guardamos, para qué la usamos, quién puede verla y cómo podés controlarla. Complementa los <Link to="/terminos" className="text-emerald-700 underline dark:text-emerald-400">Términos y Condiciones</Link>.
        </p>
      }
      sections={sections}
    />
  )
}
