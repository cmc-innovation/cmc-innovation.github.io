// Portafolio público: solo lee y muestra
(() => {
  const MAX_TAGS = 4;           // etiquetas visibles en la tarjeta (el modal muestra todas)
  const MAX_TELEFONOS = 3;      // capturas de teléfono en la tarjeta
  const CATEGORIA_MOVIL = 'movil'; // en esta sección las tarjetas muestran la versión teléfono

  const $ = id => document.getElementById(id);
  const grid = $('grid-proyectos');
  const visor = $('visor');
  const medio = $('visor-medio');
  const visorImg = $('visor-img');
  const contador = $('visor-contador');
  const tira = $('visor-tira');

  let fotos = [], actual = 0, pedido = 0;
  let todos = [];               // trabajos publicados
  let filtro = 'todos';         // categoría elegida en los filtros
  let proyecto = null;          // proyecto abierto en el modal
  let vista = 'compu';          // 'compu' o 'movil'
  const cache = new Map(); // ruta -> Image ya pedida (el navegador la reutiliza)

  // Un trabajo puede tener varias categorías (si no, se usa la categoría única de siempre)
  const categoriasDe = p => (p.categorias && p.categorias.length ? p.categorias : [p.categoria]);

  function crear(tag, clase, texto) {
    const el = document.createElement(tag);
    if (clase) el.className = clase;
    if (texto) el.textContent = texto;
    return el;
  }

  // Empieza a descargar la imagen en cuanto se pide, para que el cambio sea instantáneo
  function precargar(ruta) {
    if (!cache.has(ruta)) {
      const img = new Image();
      img.decoding = 'async';
      img.src = urlImagen(ruta);
      cache.set(ruta, img);
    }
    return cache.get(ruta);
  }

  /* ---------- Modal ---------- */
  async function mostrarFoto(i) {
    actual = (i + fotos.length) % fotos.length;
    const mio = ++pedido;
    const img = precargar(fotos[actual]);

    contador.textContent = `${actual + 1} / ${fotos.length}`;
    tira.querySelectorAll('button').forEach((b, n) => {
      b.classList.toggle('activa', n === actual);
      if (n === actual) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });

    if (!img.complete) medio.classList.add('cargando');
    try { await img.decode(); } catch { /* si falla, se muestra igual */ }
    if (mio !== pedido) return; // el usuario ya pidió otra imagen

    medio.classList.remove('cargando');
    visor.classList.toggle('movil', img.naturalHeight > img.naturalWidth);
    visorImg.src = img.src;

    // deja lista la anterior y la siguiente
    precargar(fotos[(actual + 1) % fotos.length]);
    precargar(fotos[(actual - 1 + fotos.length) % fotos.length]);
  }

  // Muestra el conjunto de imágenes de una versión (computadora o teléfono)
  function cambiarVista(v, inicio = 0) {
    vista = v;
    fotos = v === 'movil' ? proyecto.imagenes_movil : proyecto.imagenes;
    precargar(fotos[inicio]); // la que se va a ver primero tiene prioridad

    visor.classList.toggle('una', fotos.length < 2);
    document.querySelectorAll('#visor-vistas button').forEach(b =>
      b.classList.toggle('activo', b.dataset.vista === v));

    tira.replaceChildren(...fotos.map((ruta, i) => {
      const b = crear('button');
      b.type = 'button';
      b.setAttribute('aria-label', `Ver imagen ${i + 1}`);
      const img = crear('img');
      img.src = urlImagen(ruta); // misma URL que la grande: queda en caché
      img.alt = '';
      b.append(img);
      b.addEventListener('click', () => mostrarFoto(i));
      return b;
    }));
    mostrarFoto(inicio);
  }

  function abrir(p, inicio, v = 'compu') {
    proyecto = { ...p, imagenes_movil: p.imagenes_movil || [] };
    // el selector solo existe si el trabajo tiene las dos versiones
    const hayAmbas = proyecto.imagenes.length > 0 && proyecto.imagenes_movil.length > 0;
    $('visor-vistas').hidden = !hayAmbas;
    visor.classList.toggle('con-vistas', hayAmbas);
    if (hayAmbas) precargar(proyecto.imagenes_movil[0]);

    $('visor-cliente').textContent = p.cliente;
    $('visor-titulo').textContent = p.titulo;
    $('visor-desc').textContent = p.descripcion;
    $('visor-tags').replaceChildren(...p.etiquetas.map(t => crear('span', '', t)));
    visorImg.alt = p.titulo;
    visorImg.removeAttribute('src'); // evita ver un instante la imagen del proyecto anterior

    cambiarVista(hayAmbas ? v : 'compu', inicio);
    visor.showModal();
  }

  /* ---------- Tarjetas ---------- */
  function crearImagen(ruta, clase, alt) {
    const img = crear('img', clase);
    img.src = urlImagen(ruta);
    img.alt = alt;
    img.loading = 'lazy';
    return img;
  }

  // Capturas de teléfono: hasta 3 marcos verticales
  function llenarTelefonos(cont, p, rutas = p.imagenes, v = 'compu') {
    const lista = rutas.slice(0, MAX_TELEFONOS);
    const fila = crear('div', 'telefonos');
    fila.style.setProperty('--n', lista.length);
    lista.forEach((ruta, i) => {
      const b = crear('button', 'telefono');
      b.type = 'button';
      b.setAttribute('aria-label', `Ver imagen ${i + 1}`);
      b.append(crearImagen(ruta, '', ''));
      b.addEventListener('click', e => { e.stopPropagation(); abrir(p, i, v); });
      fila.append(b);
    });
    cont.append(fila);
  }

  // Capturas de escritorio: una "ventana" de navegador
  function llenarVentana(cont, p) {
    const ventana = crear('div', 'ventana');
    ventana.append(crear('div', 'ventana-barra'));
    ventana.append(p.imagenes[0]
      ? crearImagen(p.imagenes[0], 'proyecto-img', p.titulo)
      : crear('div', 'sin-imagen', 'Sin imagen'));
    cont.append(ventana);
  }

  function crearTarjeta(p) {
    const card = crear('article', 'proyecto-card showcase');
    card.dataset.categoria = categoriasDe(p).join(' ');

    // Muestra la versión teléfono si el trabajo la tiene y: se está viendo la sección Móvil,
    // o el trabajo pide mostrarla siempre (casilla del panel admin)
    const movil = p.imagenes_movil || [];
    const portadaMovil = movil.length > 0 && (p.portada_movil || filtro === CATEGORIA_MOVIL);
    const vistaInicial = portadaMovil ? 'movil' : 'compu';

    const cont = crear('div', 'img-container');
    if (portadaMovil) {
      cont.addEventListener('click', () => abrir(p, 0, 'movil'));
      card.classList.add('es-movil');
      llenarTelefonos(cont, p, movil, 'movil');
    } else if (p.imagenes[0]) {
      cont.addEventListener('click', () => abrir(p, 0));
      // Se mira la portada para saber si es captura de teléfono (vertical) o de escritorio
      cont.classList.add('cargando');
      const sonda = new Image();
      const listo = vertical => {
        cont.classList.remove('cargando');
        card.classList.toggle('es-movil', vertical);
        vertical ? llenarTelefonos(cont, p) : llenarVentana(cont, p);
      };
      sonda.onload = () => listo(sonda.naturalHeight > sonda.naturalWidth);
      sonda.onerror = () => listo(false);
      sonda.src = urlImagen(p.imagenes[0]);
    } else {
      llenarVentana(cont, p);
    }

    const tags = crear('div', 'tags');
    p.etiquetas.slice(0, MAX_TAGS).forEach(t => tags.append(crear('span', '', t)));
    if (p.etiquetas.length > MAX_TAGS)
      tags.append(crear('span', 'mas', `+${p.etiquetas.length - MAX_TAGS}`));

    const info = crear('div', 'proyecto-info');
    info.append(crear('p', 'cliente', p.cliente), crear('h3', '', p.titulo),
                crear('p', 'desc', p.descripcion), tags);

    if (!portadaMovil && p.imagenes.length > 1) {
      const tiraMini = crear('div', 'tira');
      p.imagenes.slice(1, 4).forEach((ruta, i) => {
        const b = crear('button');
        b.setAttribute('aria-label', `Ver imagen ${i + 2}`);
        b.append(crearImagen(ruta, '', ''));
        b.addEventListener('click', () => abrir(p, i + 1));
        tiraMini.append(b);
      });
      info.append(tiraMini);
    }
    if (p.imagenes.length) {
      const boton = crear('button', 'link-proyecto', `Ver imágenes (${p.imagenes.length + (p.imagenes_movil || []).length}) →`);
      boton.addEventListener('click', () => abrir(p, 0, vistaInicial));
      info.append(boton);
    }

    const cuerpo = crear('div', 'showcase-cuerpo');
    cuerpo.append(cont, info);
    card.append(cuerpo);
    return card;
  }

  function pintarFiltros(categorias) {
    if (filtro !== 'todos' && !categorias.some(c => c.slug === filtro)) filtro = 'todos';
    const botones = [{ slug: 'todos', nombre: 'Todos' }, ...categorias].map(c => {
      const b = crear('button', c.slug === filtro ? 'filtro activo' : 'filtro', c.nombre);
      b.dataset.filtro = c.slug;
      return b;
    });
    $('filtros').replaceChildren(...botones);
  }

  // Dibuja las tarjetas de la categoría elegida (un trabajo con varias categorías sale una sola vez)
  function pintar() {
    const lista = todos.filter(p => filtro === 'todos' || categoriasDe(p).includes(filtro));
    grid.replaceChildren(...(lista.length
      ? lista.map(crearTarjeta)
      : [crear('p', 'section-desc', 'Aún no hay trabajos en esta categoría.')]));
  }

  async function cargar() {
    const [{ data, error }, cats] = await Promise.all([
      db.from('proyectos').select('*').eq('visible', true).order('creado', { ascending: false }),
      db.from('categorias').select('*').order('nombre')
    ]);
    if (error) {
      grid.replaceChildren(crear('p', 'section-desc', 'No pudimos cargar el portafolio. Intenta más tarde.'));
      return;
    }
    todos = data;
    if (cats.data) pintarFiltros(cats.data);
    pintar();
  }

  $('filtros').addEventListener('click', e => {
    const b = e.target.closest('.filtro');
    if (!b || b.dataset.filtro === filtro) return;
    filtro = b.dataset.filtro;
    $('filtros').querySelectorAll('.filtro').forEach(x => x.classList.toggle('activo', x === b));
    pintar();
  });

  /* ---------- Controles del modal ---------- */
  $('visor-cerrar').addEventListener('click', () => visor.close());
  $('visor-ant').addEventListener('click', () => mostrarFoto(actual - 1));
  $('visor-sig').addEventListener('click', () => mostrarFoto(actual + 1));
  $('visor-vistas').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b && b.dataset.vista !== vista) cambiarVista(b.dataset.vista);
  });
  visor.addEventListener('click', e => { if (e.target === visor) visor.close(); }); // clic fuera
  visor.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') mostrarFoto(actual - 1);
    if (e.key === 'ArrowRight') mostrarFoto(actual + 1);
  });

  // Disuasión: sin clic derecho ni arrastrar en las imágenes del portafolio
  ['contextmenu', 'dragstart'].forEach(evento =>
    document.addEventListener(evento, e => {
      if (e.target.closest('#grid-proyectos img, #visor')) e.preventDefault();
    }));

  cargar();
})();