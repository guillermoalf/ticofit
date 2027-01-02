/**
 * Landing page content — single source of truth.
 *
 * Every string, price and class shown on the public site lives here. Do not
 * hardcode copy in components. Copy comes from the approved artboards in
 * design/landing/reference, written in voseo throughout.
 *
 * PENDIENTE marks content Jeremy has not sent yet. Never replace one with
 * invented data — it stays visible on the page until the real value arrives.
 *
 * Sign-in is invite-only, so "Reservar" / "Comprar" CTAs open WhatsApp. The one
 * way into /login is the header's "Ingresar" (clients and the desk computers).
 */

import { BRAND } from "@/config/brand";

export const PENDIENTE = "[Pendiente — Jeremy]" as const;

export type Img = { src: string; alt: string };
export type LinkItem = { label: string; href: string };
export type SedeId = "bellavista" | "cafe";
/** "abierta" shows its schedule; "proximamente" hides it behind a waitlist. */
export type SedeEstado = "abierta" | "proximamente";
/** A hero cut-out (see `home.hero.slides`). */
export type Figura = { src: string; alt: string; tamano: "ancha" | "baja" | "media" | "alta" };
/** A bookable service in the schedule: one chip, one or more discipline slugs. */
export type ServicioHorario = { id: string; nombre: string; slugs: string[] };

const whatsappUrl = `https://wa.me/${BRAND.contact.whatsapp}`;
const mapsUrl = BRAND.mapsUrl;

const img = (file: string, alt: string): Img => ({
  src: `/img/landing/${file}`,
  alt,
});

const reservar: LinkItem = { label: "Reservar", href: whatsappUrl };

export const landing = {
  meta: {
    home: {
      title: "ticofit wellness club — Un nuevo comienzo se siente.",
      description:
        "Tu club de bienestar en San José. Entrená, comé bien y recuperate en un solo lugar.",
    },
    numa: {
      title: "nüma protein bar & coffee",
      description: "El bar del club, solo en ticofit parque del café.",
    },
    membresias: {
      title: "Membresías",
      description:
        "Planes de ticofit geroma y ticofit parque del café. Precios mensuales, IVA aparte.",
    },
    comunidad: {
      title: "Comunidad",
      description: "ticofit wellness club: la nueva sede frente al Parque del Café, el club en Rohrmoser y la comunidad que entrena junta.",
    },
  },

  contacto: {
    telefono: "+506 8827-2099",
    whatsappUrl,
    mapsUrl,
  },

  nav: {
    sedesLabel: "Sedes",
    sedesMenu: [
      { label: "ticofit parque del café", sub: "Abre pronto", href: "/?sede=cafe#sedes" },
      { label: "ticofit geroma", sub: "Rohrmoser", href: "/?sede=bellavista#sedes" },
    ],
    links: [
      { label: "Clases", href: "/#horario" },
      { label: "nüma protein bar & coffee", href: "/numa", logo: "numa" },
      { label: "Membresías", href: "/membresias" },
      { label: "Comunidad", href: "/comunidad" },
    ],
    reservar,
    ingresar: { label: "Ingresar", href: "/login" },
    inicioLabel: "ticofit, inicio",
    menuLabel: "Menú",
    abrirMenu: "Abrir menú",
    cerrarMenu: "Cerrar menú",
  },

  footer: {
    tagline: { linea: "Un nuevo comienzo", italica: "se siente." },
    whatsappCta: { label: "Escribinos por WhatsApp", href: whatsappUrl },
    sedes: {
      titulo: "SEDES",
      items: [
        { nombre: "ticofit parque del café", detalle: "Abre pronto" },
        { nombre: "ticofit geroma", detalle: "Rohrmoser, San José" },
      ],
    },
    contacto: {
      titulo: "CONTACTO",
      comoLlegar: "Cómo llegar",
      instagram: { label: "Instagram · @tico.fit", href: BRAND.socials.instagram },
    },
    club: {
      titulo: "EL CLUB",
      links: [
        { label: "Clases", href: "/#horario" },
        { label: "Numa ProteinBar", href: "/numa" },
        { label: "Membresías", href: "/membresias" },
      ],
    },
    copyright: "© 2026 ticofit wellness club · San José, Costa Rica",
  },

  home: {
    hero: {
      eyebrow: "Clubs de bienestar en San José, Rohrmoser",
      sliderLabel: "Servicios de ticofit",
      tabsLabel: "Elegí un servicio",
      /**
       * One slide per service, in this order. `figura` is a cut-out PNG with a
       * transparent background in public/hero/ — replace the file to change it;
       * null (or a missing file) shows the slide with colour and text only. `cta`
       * is the link under the description. `fondo` is a
       * palette token from BRAND (all pass AA against verde profundo text).
       * `tamano` sizes the figure box so each cut-out covers about the same
       * share of the word: "ancha" for landscape cut-outs, "media" for bulky
       * ones, "alta" for tall, narrow ones, "baja" for a landscape cut-out that
       * should only graze the top of the word.
       */
      slides: [
        {
          id: "open-gym",
          nombre: "Open Gym",
          descripcion:
            "Tu rutina, a tu ritmo. Pesas libres y espacio para entrenar cuando te quede bien, sin reservar, en un gym tranquilo y sin filas.",
          cta: { label: "Ver horario del club", href: "/#horario" },
          fondo: "lineaTag",
          figura: { src: "/hero/open-gym.png", alt: "Persona entrenando en el open gym", tamano: "alta" as const } as Figura | null,
        },
        {
          id: "personal",
          nombre: "Personal Training",
          descripcion:
            "Un coach para vos. Un plan hecho a tu medida, seguimiento en cada sesión y ajustes según tu avance.",
          cta: { label: "Hablar con un coach", href: whatsappUrl },
          fondo: "amarilloVerde",
          figura: { src: "/hero/personal.png", alt: "Coach acompañando a una persona en una sentadilla", tamano: "alta" as const } as Figura | null,
        },
        {
          id: "functional",
          nombre: "Functional System",
          descripcion:
            "Entrená para moverte mejor fuera del gym. Circuitos guiados de fuerza, cardio y coordinación que cambian cada clase, con un coach que adapta todo a tu nivel.",
          cta: { label: "Ver horarios", href: "/?sede=cafe&servicio=functional#horario" },
          fondo: "bandaSalvia",
          figura: { src: "/hero/functional.png", alt: "Persona en un entrenamiento funcional", tamano: "alta" as const } as Figura | null,
        },
        {
          id: "mova",
          nombre: "Pilates Reformer, Yoga & Barre",
          descripcion:
            "El Salón Mova: fuerza sin impacto, flexibilidad y calma. Grupos pequeños, con guía en cada movimiento desde la primera clase.",
          cta: { label: "Ver horarios", href: "/?sede=cafe&servicio=mova#horario" },
          fondo: "limaClaro",
          figura: { src: "/hero/reformer.png", alt: "Persona entrenando en un reformer de pilates", tamano: "ancha" as const } as Figura | null,
        },
        {
          id: "run-club",
          nombre: "Run Club",
          descripcion: "Corré en comunidad. Salidas en grupo para sumar kilómetros, ritmo y buena compañía.",
          cta: { label: "Escribinos por WhatsApp", href: whatsappUrl },
          fondo: "celeste",
          figura: { src: "/hero/run-club.png", alt: "Persona corriendo", tamano: "alta" as const } as Figura | null,
        },
        {
          id: "recovery",
          nombre: "Recovery",
          descripcion:
            "La otra mitad del entrenamiento. Sauna, terapia infrarroja y cold plunge para que tu cuerpo se recupere y llegues con ganas a la siguiente clase.",
          cta: { label: "Ver horarios", href: "/?sede=cafe&servicio=recovery#horario" },
          fondo: "niebla",
          figura: { src: "/hero/recovery.png", alt: "Persona recuperándose después de entrenar", tamano: "media" as const } as Figura | null,
        },
        {
          id: "protein-bar",
          nombre: "Protein Bar & Coffee",
          descripcion: "Batidos de proteína, café y comida real dentro del club, para antes o después de entrenar.",
          cta: { label: "Conocé nüma", href: "/numa" },
          fondo: "amarilloVerde",
          figura: null as Figura | null,
        },
        {
          id: "nutricion",
          nombre: "Nutrición y Terapia Física",
          descripcion: "Nutrición y fisioterapia dentro del club, para acompañar tu entrenamiento y tu recuperación.",
          cta: { label: "Agendá por WhatsApp", href: whatsappUrl },
          fondo: "celeste",
          figura: { src: "/hero/nutricion.png", alt: "Persona haciendo un ejercicio de terapia física con banda", tamano: "alta" as const } as Figura | null,
        },
      ],
    },
    /**
     * Right under the hero: pick a sede, see what it offers. The choice
     * (`?sede=`) filters everything below. `detalle` is how each service is
     * used; `href` (optional) is where its arrow goes.
     */
    selector: {
      /** Anchor for the navbar's Sedes links: they land here with the sede picked. */
      id: "sedes",
      /** `resaltado` gets the lima highlighter stroke. */
      titulo: { texto: "Dos clubs,", resaltado: "una sola comunidad." },
      eyebrow: "Elegí tu sede",
      zona: "Rohrmoser",
      servicios: {
        cafe: [
          { nombre: "Open gym", detalle: "Sin reserva", href: "/?sede=cafe#horario" },
          { nombre: "Personal training", detalle: "Con tu coach", href: whatsappUrl },
          { nombre: "Clases funcionales", detalle: "Con reserva", href: "/?sede=cafe&servicio=functional#horario" },
          {
            nombre: "Salón Mova",
            incluye: "Pilates, barre, yoga, baile y pilates reformer",
            detalle: "Con reserva",
            href: "/?sede=cafe&servicio=mova#horario",
          },
          {
            nombre: "Recovery",
            incluye: "Sauna, cold plunge y terapia roja",
            detalle: "Con reserva",
            href: "/?sede=cafe&servicio=recovery#horario",
          },
          { nombre: "nüma protein bar & coffee", detalle: "Dentro del club", href: "/numa" },
          { nombre: "Coworking", detalle: "Dentro del club", href: null },
        ],
        bellavista: [
          { nombre: "Open gym", detalle: "Sin reserva", href: "/?sede=bellavista#horario" },
          { nombre: "Entrenamiento personal", detalle: "Paquetes de 4, 8 y 12", href: "/?sede=bellavista#horario" },
          { nombre: "Funcional", detalle: "Con reserva", href: "/?sede=bellavista&servicio=functional#horario" },
          { nombre: "Nutrición y Fisioterapia", detalle: "Con cita", href: whatsappUrl },
          { nombre: "Medición InBody", detalle: "Una vez al mes", href: whatsappUrl },
        ],
      } as Record<SedeId, { nombre: string; incluye?: string; detalle: string; href: string | null }[]>,
    },
    /**
     * The two sedes as the home page shows them. The selection lives in the
     * URL (`?sede=`), set by the sede picker under the hero.
     */
    sedes: {
      porDefecto: "cafe" as SedeId,
      lista: [
        { id: "cafe" as SedeId, nombre: "ticofit parque del café", corto: "Parque del Café", detalle: null, estado: "proximamente" as SedeEstado },
        { id: "bellavista" as SedeId, nombre: "ticofit geroma", corto: "Geroma", detalle: "Rohrmoser", estado: "abierta" as SedeEstado },
      ],
      /** Shown for a sede whose `estado` is "proximamente". */
      proximamente: {
        titulo: "Abrimos pronto.",
        texto:
          "Las clases y horarios de esta sede aparecen acá el día que abramos. Dejanos tus datos y te avisamos primero.",
      },
    },
    /** Waitlist modal for a sede that hasn't opened yet. */
    listaEspera: {
      boton: "Entrar en lista de espera",
      titulo: "Lista de espera",
      texto: "Dejanos tus datos y te avisamos apenas abramos ticofit parque del café.",
      campos: {
        nombre: { label: "Nombre completo", error: "Escribí tu nombre completo." },
        telefono: { label: "Teléfono", ayuda: "8 dígitos, con o sin +506", error: "Escribí un teléfono de Costa Rica de 8 dígitos." },
        email: { label: "Correo", error: "Escribí un correo válido." },
      },
      enviar: "Entrar en la lista",
      enviando: "Enviando…",
      exito: "Listo, te avisamos apenas abramos.",
      error: "No pudimos guardar tus datos. Probá de nuevo en un momento.",
      cerrar: "Cerrar",
      /** Pre-filled WhatsApp message from the staff waitlist view. */
      whatsapp: "Hola {nombre}, te escribimos de ticofit: ¡ya abrimos en {sede}!",
    },
    /**
     * Two maps, one per sede. `coords` feed a keyless Google Maps embed;
     * null shows a "pronto" card until Jeremy sends the location.
     */
    ubicacion: {
      id: "ubicacion",
      eyebrow: "Ubicación",
      cambiarSede: "Ver la ubicación de otra sede",
      titulo: "Vení a",
      tituloItalico: "conocernos.",
      waze: "Abrir en Waze",
      googleMaps: "Abrir en Google Maps",
      mapaTitulo: "Mapa de {sede}",
      credito: "© OpenStreetMap",
      pin: "ticofit.",
      pendiente: "La ubicación exacta la anunciamos pronto.",
      sedes: [
        {
          id: "cafe" as SedeId,
          nombre: "ticofit parque del café",
          detalle: "Abre pronto",
          coords: [9.9419345, -84.1157282] as [number, number] | null,
          href: "https://www.google.com/maps/search/?api=1&query=9.9419345,-84.1157282" as string | null,
        },
        {
          id: "bellavista" as SedeId,
          nombre: "ticofit geroma",
          detalle: "Rohrmoser, San José",
          coords: [9.9511475, -84.1239449] as [number, number] | null,
          href: mapsUrl as string | null,
        },
      ],
    },
    empezar: {
      id: "primera-clase",
      titulo: "¿No sabés por dónde empezar?",
      texto: "Vení a una clase suelta antes de decidirte. Sin membresía y sin compromiso.",
      ofertas: [
        {
          titulo: "PRIMERA CLASE",
          texto: "Una clase a elegir. La forma más fácil de conocer ticofit.",
          precio: "₡20.000",
          cta: { label: "RESERVAR", href: whatsappUrl },
        },
        {
          titulo: "CLASE + RECOVERY",
          texto: "Una clase y una sesión de sauna y cold plunge. La experiencia completa.",
          precio: "₡45.000",
          cta: { label: "RESERVAR", href: whatsappUrl },
        },
      ],
      ivaLabel: "+ IVA",
    },
    horario: {
      id: "horario",
      eyebrow: "Horario",
      titulo: "Planeá tu",
      tituloItalico: "semana.",
      diasLabel: "Elegí un día",
      hoy: "Hoy",
      filtroLabel: "Elegí una clase",
      columnas: { hora: "Hora", clase: "Clase", coach: "Coach", cupos: "Cupos" },
      cupo: "cupo disponible",
      cupos: "cupos disponibles",
      lleno: "Lleno",
      vacio: {
        dia: "Ese día el club está cerrado.",
        servicio: "No hay espacios de esta clase ese día.",
        hoy: "Ya no quedan espacios hoy. Probá con mañana.",
        semana: "Todavía no hay clases esta semana.",
        error: "No pudimos cargar el horario. Escribinos por WhatsApp.",
      },
      cargando: "Cargando horario…",
      /** Members book from their portal: it asks them to log in first. */
      reservar: { label: "Reservar", href: "/portal/clases" },
      /** Open gym needs no booking. Prices come from `membresias.bellavista`. */
      bellavista: {
        titulo: "Open gym, sin reservas.",
        texto:
          "En ticofit geroma llegás a la hora que te quede bien. Si tenés entrenamiento personal, el horario lo coordinás directamente con tu coach. Las clases funcionales sí se reservan: los espacios están abajo.",
        horarioTitulo: "Horario del club",
        horario: [
          { dias: "Lunes a viernes", horas: "6:00 a. m. – 9:00 p. m." },
          { dias: "Sábado", horas: "8:00 a. m. – 12:00 m. d." },
        ],
        membresiaTitulo: "Membresía mensual",
        personalTitulo: "Entrenamiento personal",
        personalTexto:
          "Se cobra aparte de la mensualidad: siempre pagás el open gym y, si querés personal, le sumás un paquete.",
        porSesion: "por sesión",
        cta: { label: "Escribinos por WhatsApp", href: whatsappUrl },
      },
      /** Shown above the class chips: what is never booked. */
      sinReserva: "El open gym no se reserva: llegás cuando te quede bien.",
      /**
       * What is booked at each sede, as chips. `id` is what `?servicio=` and the
       * hero links use; `slugs` are discipline slugs in the system (Salón Mova
       * groups several). Times, coaches and spots come live from the schedule.
       */
      servicios: {
        cafe: [
          { id: "functional", nombre: "Clases funcionales", slugs: ["functional"] },
          { id: "mova", nombre: "Salón Mova", slugs: ["reformer", "pilates", "yoga", "barre", "baile"] },
          { id: "recovery", nombre: "Recovery", slugs: ["recovery"] },
        ],
        bellavista: [{ id: "functional", nombre: "Funcional", slugs: ["functional"] }],
      } as Record<SedeId, ServicioHorario[]>,
    },
    resenas: {
      eyebrow: "Reseñas",
      rating: "4.9",
      estrellasLabel: "4.9 de 5 estrellas en Google",
      cantidadLabel: "19 reseñas en Google",
      verTodas: { label: "Ver todas en Google", href: mapsUrl },
      siguiente: "Siguiente reseña",
      progresoLabel: "Progreso de las reseñas",
    },
  },

  /**
   * nüma, the bar inside ticofit parque del café. Names come from the owner's
   * menu (Guillermo, 2026-12-30); photos in public/numa. Prices and the protein
   * shakes' names are still on their way: the page shows neither until then.
   */
  numa: {
    hero: {
      titulo: "nüma",
      tagline: "protein bar & coffee",
      cta: { label: "Ver el menú", href: "#menu" },
      lugar: "ticofit parque del café",
      estado: "Abre pronto",
      verBatido: "Ver batido",
      /**
       * Each shake with the ingredients it is photographed with. Fruit spots:
       * `a` is the angle around the glass (0 front, ±180 behind), `r` the
       * distance from it, `y` the height (0 top, 1 bottom) and `t` the size,
       * all in shake heights.
       */
      batidos: [
        {
          src: "/numa/giro-mango.webp",
          alt: "Batido de nüma con mango, pitahaya y almendras",
          fondo: "verde",
          frutas: [
            { src: "/numa/fruta-mango.webp", a: -62, r: 0.46, y: 0.36, t: 0.3, giro: -8 },
            { src: "/numa/fruta-pitahaya.webp", a: 58, r: 0.47, y: 0.56, t: 0.32, giro: 6 },
            { src: "/numa/fruta-pitahaya-trozo.webp", a: -118, r: 0.44, y: 0.74, t: 0.21, giro: 14 },
            { src: "/numa/fruta-almendra.webp", a: -38, r: 0.42, y: 0.9, t: 0.1, giro: 0 },
            { src: "/numa/fruta-almendra.webp", a: 125, r: 0.5, y: 0.24, t: 0.09, giro: 70 },
          ],
        },
        {
          src: "/numa/giro-papaya.webp",
          alt: "Batido de nüma con papaya, fresa y maracuyá",
          fondo: "lima",
          frutas: [
            { src: "/numa/fruta-papaya.webp", a: 62, r: 0.47, y: 0.48, t: 0.33, giro: -10 },
            { src: "/numa/fruta-maracuya.webp", a: -58, r: 0.46, y: 0.7, t: 0.22, giro: 0 },
            { src: "/numa/fruta-fresa.webp", a: -120, r: 0.46, y: 0.34, t: 0.17, giro: -16 },
            { src: "/numa/fruta-fresa.webp", a: 42, r: 0.44, y: 0.86, t: 0.15, giro: 24 },
          ],
        },
        {
          src: "/numa/giro-naranja.webp",
          alt: "Batido de nüma con naranja, coco y hierbabuena",
          fondo: "celeste",
          frutas: [
            { src: "/numa/fruta-naranja.webp", a: -60, r: 0.47, y: 0.42, t: 0.27, giro: 0 },
            { src: "/numa/fruta-coco.webp", a: 58, r: 0.47, y: 0.62, t: 0.28, giro: -6 },
            { src: "/numa/fruta-naranja-gajo.webp", a: 122, r: 0.5, y: 0.28, t: 0.16, giro: 10 },
            { src: "/numa/fruta-coco-trozo.webp", a: -122, r: 0.46, y: 0.72, t: 0.17, giro: 12 },
            { src: "/numa/fruta-hierbabuena.webp", a: -36, r: 0.44, y: 0.88, t: 0.15, giro: -12 },
          ],
        },
      ],
    },
    shakes: {
      id: "shakes",
      nombre: "Protein shakes",
      titulo: "Protein",
      tituloItalico: "shakes",
      anterior: "Batidos anteriores",
      siguiente: "Más batidos",
      alt: "Protein shake de nüma",
      fotos: ["9919", "9940", "9923", "9873", "9801", "9887", "9786", "9766", "9740", "9719", "9856", "9770"].map(
        (n) => `/numa/shake-${n}.webp`,
      ),
    },
    brunch: {
      id: "brunch",
      nombre: "Brunch",
      platos: [
        { nombre: "Rancheros nüma", img: "/numa/rancheros.webp" },
        { nombre: "Pancakes de vainilla", img: "/numa/pancakes-plato.webp" },
        { nombre: "Open omelette", img: "/numa/omelette.webp" },
        { nombre: "Shakshuka roja con queso feta y aguacate", img: "/numa/shakshuka.webp" },
        { nombre: "Huevos al gusto", img: "/numa/huevos.webp" },
      ],
    },
    tostadas: {
      id: "tostadas",
      nombre: "Tostadas",
      platos: [
        { nombre: "Salmón ahumado", img: "/numa/tostada-salmon.webp" },
        { nombre: "Aguacate y culantro", img: "/numa/tostada-aguacate.webp" },
        { nombre: "Labneh", img: "/numa/tostada-labneh.webp" },
        { nombre: "Pesto y mini mozzarella", img: "/numa/tostada-pesto.webp" },
        { nombre: "Dulce", img: "/numa/tostada-dulce.webp" },
      ],
    },
    sandwiches: {
      id: "sandwiches",
      nombre: "Sándwiches",
      platos: [
        { nombre: "Salmón", img: "/numa/sandwich-salmon.webp" },
        { nombre: "Pollo", img: "/numa/sandwich-pollo.webp" },
        { nombre: "Roast beef", img: "/numa/sandwich-roast-beef.webp" },
      ],
    },
    ensaladas: {
      id: "ensaladas",
      nombre: "Ensaladas",
      platos: [
        { nombre: "Ensalada César", img: "/numa/ensalada-cesar-plato.webp" },
        { nombre: "Ensalada de salmón", img: "/numa/ensalada-salmon.webp" },
      ],
    },
    jugos: {
      id: "jugos",
      nombre: "Jugos funcionales",
      titulo: "Jugos",
      tituloItalico: "funcionales",
      img: { src: "/numa/jugo-iluminador.webp", alt: "Jugo Iluminador de nüma, con naranja, zanahoria, jengibre y maracuyá" },
      adorno: "/numa/citricos.webp",
      lista: [
        { nombre: "Iluminador", ingredientes: ["Naranja", "Zanahoria", "Jengibre", "Maracuyá"] },
        { nombre: "Detox", ingredientes: ["Pepino", "Manzana verde", "Espinaca", "Naranja"] },
        { nombre: "Rejuvenecedor", ingredientes: ["Fresas", "Remolacha", "Arándanos", "Hierbabuena"] },
        { nombre: "Antiinflamatorio", ingredientes: ["Mango", "Maracuyá", "Cúrcuma", "Naranja", "Limón"] },
        { nombre: "Energizante", ingredientes: ["Apio", "Pepino", "Limón", "Espinaca"] },
      ],
    },
    cierre: { cta: { label: "Ver la sede", href: "/?sede=cafe#sedes" } },
  },

  membresias: {
    kicker: "LOS PLANES",
    titulo: "Elegí cómo querés",
    tituloItalico: "vivir ticofit.",
    tabsLabel: "Sede",
    porDefecto: "cafe" as SedeId,
    tabs: [
      { id: "cafe" as SedeId, label: "ticofit parque del café", corto: "Parque del Café" },
      { id: "bellavista" as SedeId, label: "ticofit geroma", corto: "Geroma" },
    ],
    ivaMes: "+ IVA · al mes",
    bellavista: {
      openGym: {
        kicker: "LA MENSUALIDAD",
        nombre: "Open gym",
        precio: "₡40.000",
        incluye: [
          "Entrada libre todo el horario del club",
          "Coach en piso para corregirte la técnica",
          "Medición mensual con InBody",
          "Fisioterapia y nutrición con cita",
        ],
        cta: { label: "Empezar con open gym", href: whatsappUrl },
      },
      personal: {
        kicker: "SI QUERÉS ACOMPAÑAMIENTO",
        nombre: "Entrenamiento personal",
        texto: "Se suma a la mensualidad. Entre más sesiones, menos pagás por cada una.",
        paquetes: [
          { label: "4 sesiones al mes", precio: "₡17.500" },
          { label: "8 sesiones al mes", precio: "₡15.000" },
          { label: "12 sesiones al mes", precio: "₡12.500" },
        ],
        sufijo: " c/u + IVA",
        cta: { label: "Hablar con un coach", href: whatsappUrl },
      },
    },
    cafe: {
      planes: [
        {
          nombre: "Premium",
          kicker: "PARA EMPEZAR",
          precio: "₡60.000",
          tono: "oscuro" as const,
          badge: null,
          incluye: [
            "Open gym sin límite",
            "Clase funcional todos los días",
            "4 clases al mes en el salón mova",
            "Medición mensual con InBody",
          ],
          cta: { label: "Empezar con Premium", href: whatsappUrl },
        },
        {
          nombre: "Plus Premium",
          kicker: "EL MÁS ESCOGIDO",
          precio: "₡80.000",
          tono: "medio" as const,
          badge: null,
          incluye: [
            "Open gym sin límite",
            "Clase funcional todos los días",
            "8 clases al mes en el salón mova",
            "Medición mensual con InBody",
          ],
          cta: { label: "Empezar con Plus Premium", href: whatsappUrl },
        },
        {
          nombre: "Plus +",
          kicker: "ENTRENO Y RECUPERACIÓN",
          precio: "₡100.000",
          tono: "lima" as const,
          badge: "EL MÁS COMPLETO",
          incluye: [
            "Todo lo de Plus Premium",
            "Sesiones de recovery en el salón reset",
            "Sauna, cold plunge y luz roja",
            "Prioridad para reservar",
          ],
          cta: { label: "Empezar con Plus +", href: whatsappUrl },
        },
      ],
      comparativa: {
        titulo: "Todo de un",
        tituloItalico: "vistazo.",
        encabezado: "QUÉ INCLUYE",
        columnas: ["Premium", "Plus Premium", "Plus +"],
        filas: [
          { fila: "Open gym", valores: ["Sin límite", "Sin límite", "Sin límite"] },
          { fila: "Clase funcional diaria", valores: ["Sin límite", "Sin límite", "Sin límite"] },
          { fila: "Clases del salón mova", valores: ["4 al mes", "8 al mes", "8 al mes"] },
          { fila: "Recovery en el salón reset", valores: ["—", "—", "Incluido"] },
          { fila: "Medición mensual con InBody", valores: ["Incluida", "Incluida", "Incluida"] },
          { fila: "Numa ProteinBar", valores: ["Acceso", "Acceso", "Acceso"] },
        ],
        filaPrecio: {
          label: "PRECIO MENSUAL",
          valores: ["₡60.000", "₡80.000", "₡100.000"],
          sufijo: "+ IVA",
        },
      },
      recovery: {
        kicker: "SALÓN RESET",
        titulo: ["Sauna, cold plunge", "y luz roja."],
        texto:
          "Lo que hace que al día siguiente puedas volver. Viene incluido en Plus + o lo comprás por sesión.",
        img: img("sauna.jpg", "Sauna con terapia de luz roja en el salón reset"),
        precios: [
          { label: "1 sesión", precio: "₡25.000", sufijo: " + IVA" },
          { label: "2 sesiones", precio: "₡22.500", sufijo: " c/u + IVA" },
          { label: "3 sesiones", precio: "₡20.000", sufijo: " c/u + IVA" },
          { label: "4 sesiones", precio: "₡17.500", sufijo: " c/u + IVA" },
        ],
      },
      sueltas: {
        titulo: "¿Querés probar antes de",
        tituloItalico: "comprometerte?",
        texto:
          "Comprá clases sueltas y vení cuando puedas. Entre más clases, menos pagás por cada una.",
        paquetes: [
          {
            titulo: "4 CLASES AL MES",
            precio: "₡20.000",
            nota: "Una clase por semana, para probar sin amarrarte.",
          },
          {
            titulo: "8 CLASES AL MES",
            precio: "₡18.000",
            nota: "Dos por semana. El ritmo con el que sí se ven cambios.",
          },
          {
            titulo: "12 CLASES O MÁS",
            precio: "₡16.000",
            nota: "El mejor precio por clase, sin importar cuántas lleves.",
          },
        ],
        sufijo: "por clase · + IVA",
        cta: { label: "Comprar", href: whatsappUrl },
        nota: {
          texto: "También estamos armando planes de coworking y de cumpleaños.",
          link: { label: "Consultá aquí", href: whatsappUrl },
        },
      },
    },
    cta: {
      titulo: "¿Todavía no sabés cuál te sirve?",
      texto: "Escribinos y te ayudamos a escoger en dos minutos.",
      boton: { label: "Escribinos por WhatsApp", href: whatsappUrl },
    },
  },

  /**
   * /comunidad: the people of ticofit, told with their own footage. Videos
   * live in public/video/comunidad (edited from Jeremy's clips: slowed to
   * 1/1.6, muted, warm grade). Each scene's poster JPG shows while the video
   * loads and for anyone who prefers reduced motion.
   */
  comunidad: {
    titulo: "Comunidad",
    /**
     * One continuous video (16:9 on desktop, 9:16 on phones) cut into three
     * scenes; `desde` is the second each scene's title takes over. Re-render
     * the video and these change together.
     */
    video: {
      horizontal: "/video/comunidad/escenas-horizontal.mp4",
      vertical: "/video/comunidad/escenas-vertical.mp4",
      alt: "Miembros de ticofit estirando en el parque, entrenando en el club, corriendo y desayunando juntos",
    },
    escenas: [
      {
        desde: 0,
        titulo: "Nuevo ticofit wellness club, frente al Parque del Café",
        cta: { tipo: "listaEspera", label: "Entrar en la lista de espera" },
        poster: { horizontal: "/video/comunidad/escena-1-horizontal.jpg", vertical: "/video/comunidad/escena-1-vertical.jpg" },
      },
      {
        desde: 5.6,
        titulo: "El mejor wellness club en Rohrmoser",
        cta: { tipo: "link", label: "Ver nuestros servicios", href: "/?sede=bellavista" },
        poster: { horizontal: "/video/comunidad/escena-2-horizontal.jpg", vertical: "/video/comunidad/escena-2-vertical.jpg" },
      },
      {
        desde: 11,
        titulo: "Más que un gimnasio, somos una comunidad",
        cta: { tipo: "link", label: "Unite a nuestra comunidad", href: whatsappUrl },
        poster: { horizontal: "/video/comunidad/escena-3-horizontal.jpg", vertical: "/video/comunidad/escena-3-vertical.jpg" },
      },
    ],
  },
} as const;

export type Landing = typeof landing;
