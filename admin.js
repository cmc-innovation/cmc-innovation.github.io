const $ = id => document.getElementById(id);
const bucket = () => db.storage.from('proyectos');
let editando = null;   // proyecto que se está editando
// Dos galerías: versión computadora (principal) y versión teléfono (opcional).
// Cada foto es { ruta } si ya está guardada, o { archivo, url } si falta subirla.
const galerias = {
  compu: { fotos: [], arrastrada: null, caja: 'miniaturas', zona: 'zona', input: 'imagenes' },
  movil: { fotos: [], arrastrada: null, caja: 'miniaturas-movil', zona: 'zona-movil', input: 'imagenes-movil' }
};
const listas = () => Object.values(galerias);
let proyectos = [];
let categorias = [];
let pesos = new Map(); // ruta de cada imagen guardada -> bytes

let relojAviso;
const avisar = texto => {
  $('aviso').textContent = texto;
  clearTimeout(relojAviso);
  if (texto && texto !== 'Guardando...') relojAviso = setTimeout(() => avisar(''), 5000);
};
const origen = f => f.url || urlImagen(f.ruta);
// Categorías marcadas en el formulario (slugs)
const leerCategorias = () => [...document.querySelectorAll('#categorias-check input:checked')].map(i => i.value);
// Un trabajo puede tener varias categorías (si no, se usa la categoría única de siempre)
const categoriasDe = p => (p.categorias && p.categorias.length ? p.categorias : [p.categoria]);
const leerEtiquetas = () => $('etiquetas').value.split(',').map(t => t.trim()).filter(Boolean);

function crear(tag, clase, texto) {
  const el = document.createElement(tag);
  if (clase) el.className = clase;
  if (texto) el.textContent = texto;
  return el;
}
function boton(texto, accion) {
  const b = crear('button', 'filtro', texto);
  b.type = 'button';
  b.addEventListener('click', accion);
  return b;
}

// Ventana de confirmación con el estilo del panel
function confirmar(texto) {
  const d = crear('dialog', 'confirmar');
  const form = crear('form');
  form.method = 'dialog';
  const no = crear('button', 'filtro', 'Cancelar');
  const si = crear('button', 'filtro activo', 'Sí, borrar');
  si.value = 'si';
  const acciones = crear('div', 'confirmar-acciones');
  acciones.append(no, si);
  form.append(crear('h3', '', 'Confirmar'), crear('p', '', texto), acciones);
  d.append(form);
  document.body.append(d);
  d.showModal();
  return new Promise(listo => d.addEventListener('close', () => {
    d.remove();
    listo(d.returnValue === 'si');
  }));
}

/* ---------- Sesión ---------- */
async function revisarSesion() {
  const { data: { session } } = await db.auth.getSession();
  let admin = false;
  if (session) {
    admin = (await db.rpc('es_admin')).data === true;
    if (!admin) { await db.auth.signOut(); avisar('Esta cuenta no tiene permiso.'); }
  }
  $('login').hidden = admin;
  $('panel').hidden = $('acciones').hidden = !admin;
  if (admin) { await cargar(); limpiar(); }
}

$('login').addEventListener('submit', async e => {
  e.preventDefault();
  avisar('');
  const { error } = await db.auth.signInWithPassword({ email: $('correo').value.trim(), password: $('clave').value });
  if (error) return avisar('Correo o contraseña incorrectos.');
  $('clave').value = '';
  revisarSesion();
});

$('salir').addEventListener('click', async () => {
  await db.auth.signOut();
  revisarSesion();
});

async function cargar() {
  const [c, p] = await Promise.all([
    db.from('categorias').select('*').order('nombre'),
    db.from('proyectos').select('*').order('creado', { ascending: false })
  ]);
  if (c.error || p.error) return avisar('Error al cargar: ' + (c.error || p.error).message);
  categorias = c.data;
  proyectos = p.data;
  pintarCategorias();
  pintarLista();
  medirEspacio();
}

/* ---------- Espacio ---------- */
const tamano = b => b < 1048576 ? `${Math.ceil(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`;

async function medirEspacio() {
  const nuevos = new Map();
  for (let desde = 0; ; desde += 100) {
    const { data, error } = await bucket().list('', { limit: 100, offset: desde });
    if (error) { $('espacio-texto').textContent = 'No se pudo calcular el espacio.'; return; }
    data.forEach(a => nuevos.set(a.name, a.metadata?.size || 0));
    if (data.length < 100) break;
  }
  pesos = nuevos;
  const total = [...pesos.values()].reduce((s, b) => s + b, 0);
  $('espacio-barra').value = total;
  $('espacio-texto').textContent =
    `${tamano(total)} usados de 1 GB (${(total / 1073741824 * 100).toFixed(1)} %) · ${pesos.size} imágenes`;
  pintarPeso();
}

function pintarPeso() {
  const fotos = listas().flatMap(g => g.fotos);
  const total = fotos.reduce((s, f) => s + (f.archivo ? f.archivo.size : pesos.get(f.ruta) || 0), 0);
  $('peso').textContent = fotos.length ? `Este trabajo: ${fotos.length} imágenes, ${tamano(total)}` : '';
}

/* ---------- Pestañas ---------- */
function mostrar(vista) {
  document.querySelectorAll('.vista').forEach(v => { v.hidden = v.id !== vista; });
  document.querySelectorAll('#pestanas button').forEach(b =>
    b.classList.toggle('activo', b.dataset.vista === vista));
}
document.querySelectorAll('#pestanas button').forEach(b => b.addEventListener('click', () => {
  if (b.id === 'tab-form' && editando) limpiar();
  avisar('');
  mostrar(b.dataset.vista);
}));

/* ---------- Formulario y vista previa ---------- */
function actualizarMovil() {
  const activo = $('tiene-movil').checked;
  $('grupo-movil').hidden = !activo;
  $('rotulo-compu').textContent = activo
    ? 'Imágenes — versión computadora (máx. 10 MB cada una)'
    : 'Imágenes (máx. 10 MB cada una)';
}
$('tiene-movil').addEventListener('change', actualizarMovil);

function limpiar() {
  listas().forEach(g => { g.fotos.forEach(f => f.url && URL.revokeObjectURL(f.url)); g.fotos = []; });
  editando = null;
  $('form-proyecto').reset();
  actualizarMovil();
  $('form-titulo').textContent = 'Nuevo trabajo';
  $('cancelar').textContent = 'Limpiar';
  listas().forEach(pintarMiniaturas);
}
$('cancelar').addEventListener('click', () => {
  const venia = !!editando; // "Cancelar edición" regresa a la lista; "Limpiar" solo vacía el formulario
  limpiar();
  avisar('');
  if (venia) { mostrar('vista-lista'); window.scrollTo(0, 0); }
});

const esVertical = new Map(); // url de la portada -> true si es captura de teléfono
const MAX_TAGS = 4;

function pintarPrevia() {
  // ¿la tarjeta muestra la versión teléfono? (casilla "Mostrar la vista de teléfono en la tarjeta")
  const usaMovil = $('tiene-movil').checked && $('portada-movil').checked && galerias.movil.fotos.length > 0;
  const fotos = usaMovil ? galerias.movil.fotos : galerias.compu.fotos;
  const portada = fotos.length ? origen(fotos[0]) : null;
  const sabido = usaMovil || (portada && esVertical.has(portada));
  if (portada && !sabido) {
    const sonda = new Image();
    const listo = v => { esVertical.set(portada, v); pintarPrevia(); };
    sonda.onload = () => listo(sonda.naturalHeight > sonda.naturalWidth);
    sonda.onerror = () => listo(false);
    sonda.src = portada;
  }
  const movil = usaMovil || (sabido && esVertical.get(portada));

  const card = crear('article', 'proyecto-card showcase' + (movil ? ' es-movil' : ''));
  const cont = crear('div', 'img-container');
  if (portada && !sabido) {
    cont.classList.add('cargando');
  } else if (movil) {
    const lista = fotos.slice(0, 3);
    const fila = crear('div', 'telefonos');
    fila.style.setProperty('--n', lista.length);
    lista.forEach(f => {
      const marco = crear('div', 'telefono');
      const img = crear('img');
      img.src = origen(f);
      img.alt = '';
      marco.append(img);
      fila.append(marco);
    });
    cont.append(fila);
  } else {
    const ventana = crear('div', 'ventana');
    ventana.append(crear('div', 'ventana-barra'));
    if (portada) {
      const img = crear('img', 'proyecto-img');
      img.src = portada;
      img.alt = 'Portada';
      ventana.append(img);
    } else {
      ventana.append(crear('div', 'sin-imagen', 'Sin imagen'));
    }
    cont.append(ventana);
  }

  const tags = crear('div', 'tags');
  const etiquetas = leerEtiquetas();
  etiquetas.slice(0, MAX_TAGS).forEach(t => tags.append(crear('span', '', t)));
  if (etiquetas.length > MAX_TAGS) tags.append(crear('span', 'mas', `+${etiquetas.length - MAX_TAGS}`));
  const info = crear('div', 'proyecto-info');
  info.append(
    crear('p', 'cliente', $('cliente').value || 'Cliente'),
    crear('h3', '', $('titulo').value || 'Título del trabajo'),
    crear('p', 'desc', $('descripcion').value || 'Descripción'),
    tags);
  if (fotos.length > 1) {
    const tira = crear('div', 'tira');
    fotos.slice(1, 4).forEach(f => {
      const marco = crear('button');
      marco.type = 'button';
      const img = crear('img');
      img.src = origen(f);
      img.alt = '';
      marco.append(img);
      tira.append(marco);
    });
    info.append(tira);
  }
  info.append(crear('span', 'link-proyecto', `Ver imágenes (${galerias.compu.fotos.length + ($('tiene-movil').checked ? galerias.movil.fotos.length : 0)}) →`));

  const cuerpo = crear('div', 'showcase-cuerpo');
  cuerpo.append(cont, info);
  card.append(cuerpo);
  $('previa').replaceChildren(card);
}
$('form-proyecto').addEventListener('input', pintarPrevia);

function moverFoto(g, de, a) {
  if (a < 0 || a >= g.fotos.length || de === a) return;
  g.fotos.splice(a, 0, ...g.fotos.splice(de, 1));
  pintarMiniaturas(g);
}

function pintarMiniaturas(g) {
  $(g.caja).replaceChildren(...g.fotos.map((f, i) => {
    const caja = crear('figure');
    caja.draggable = true;
    caja.addEventListener('dragstart', e => {
      g.arrastrada = i;
      e.dataTransfer.setData('text/plain', String(i));
    });
    caja.addEventListener('dragend', () => { g.arrastrada = null; });
    caja.addEventListener('dragover', e => e.preventDefault());
    caja.addEventListener('drop', e => {
      e.preventDefault();
      if (g.arrastrada !== null) moverFoto(g, g.arrastrada, i);
      else agregarArchivos(g, e.dataTransfer.files);
      g.arrastrada = null;
    });

    const img = crear('img');
    img.src = origen(f);
    img.alt = `Imagen ${i + 1}`;
    img.draggable = false;

    const izquierda = boton('←', () => moverFoto(g, i, i - 1));
    const derecha = boton('→', () => moverFoto(g, i, i + 1));
    izquierda.setAttribute('aria-label', 'Mover antes');
    derecha.setAttribute('aria-label', 'Mover después');
    izquierda.disabled = i === 0;
    derecha.disabled = i === g.fotos.length - 1;
    const flechas = crear('div', 'flechas');
    flechas.append(izquierda, crear('span', '', String(i + 1)), derecha);

    const portada = boton(i === 0 ? '★ Portada' : 'Usar de portada', () => moverFoto(g, i, 0));
    const quitar = boton('Quitar', () => { g.fotos.splice(i, 1); pintarMiniaturas(g); });
    caja.append(img, flechas, portada, quitar);
    return caja;
  }));
  pintarPeso();
  pintarPrevia();
}

function agregarArchivos(g, lista) {
  const validos = [...lista].filter(a =>
    ['image/webp', 'image/jpeg', 'image/png'].includes(a.type) && a.size <= 10 * 1024 * 1024);
  avisar(validos.length < lista.length ? 'Algunas imágenes no se agregaron: solo PNG, JPG o WEBP de máx. 10 MB.' : '');
  g.fotos.push(...validos.map(archivo => ({ archivo, url: URL.createObjectURL(archivo) })));
  pintarMiniaturas(g);
}

listas().forEach(g => {
  $(g.input).addEventListener('change', e => {
    agregarArchivos(g, e.target.files);
    e.target.value = '';
  });
  $(g.zona).addEventListener('dragover', e => e.preventDefault());
  $(g.zona).addEventListener('drop', e => {
    e.preventDefault();
    agregarArchivos(g, e.dataTransfer.files);
  });
});

$('form-proyecto').addEventListener('submit', async e => {
  e.preventDefault();
  const visible = $('visible').checked;
  const fotosCompu = galerias.compu.fotos;
  // si la casilla de teléfono está apagada, esa versión se descarta
  const fotosMovil = $('tiene-movil').checked ? galerias.movil.fotos : [];
  const elegidas = leerCategorias();
  if (!elegidas.length) return avisar('Elige al menos una categoría.');
  if (visible && !fotosCompu.length) return avisar('Para publicarlo agrega al menos una imagen.');
  $('guardar').disabled = true;
  avisar('Guardando...');
  const subidas = [];

  // Devuelve las rutas de una lista, subiendo las que aún no están guardadas
  async function subir(lista) {
    const rutas = [];
    for (const f of lista) {
      if (f.ruta) { rutas.push(f.ruta); continue; }
      const ruta = `${crypto.randomUUID()}.${f.archivo.type.split('/')[1]}`;
      const { error } = await bucket().upload(ruta, f.archivo, { cacheControl: '31536000' });
      if (error) throw error;
      subidas.push(ruta);
      rutas.push(ruta);
    }
    return rutas;
  }

  try {
    const imagenes = await subir(fotosCompu);
    const imagenesMovil = await subir(fotosMovil);
    const datos = {
      cliente: $('cliente').value.trim(),
      titulo: $('titulo').value.trim(),
      descripcion: $('descripcion').value.trim(),
      categoria: elegidas[0],   // la primera se guarda también en la columna de siempre
      categorias: elegidas,
      etiquetas: leerEtiquetas(),
      imagenes,
      visible
    };
    // solo se manda la columna si hace falta (así no estorba antes de crearla en Supabase)
    if (imagenesMovil.length || editando?.imagenes_movil?.length) datos.imagenes_movil = imagenesMovil;
    // la tarjeta solo puede mostrar el teléfono si hay imágenes de teléfono
    const portadaMovil = imagenesMovil.length > 0 && $('portada-movil').checked;
    if (portadaMovil || editando?.portada_movil) datos.portada_movil = portadaMovil;

    const consulta = editando
      ? db.from('proyectos').update(datos).eq('id', editando.id)
      : db.from('proyectos').insert(datos);
    const { error } = await consulta.select().single();
    if (error) throw error;

    const antes = [...(editando?.imagenes || []), ...(editando?.imagenes_movil || [])];
    const ahora = [...imagenes, ...imagenesMovil];
    const quitadas = antes.filter(r => !ahora.includes(r));
    if (quitadas.length) await bucket().remove(quitadas);
    limpiar();
    await cargar();
    mostrar('vista-lista');
    avisar('Guardado.');
  } catch (error) {
    if (subidas.length) await bucket().remove(subidas);
    avisar(/categorias/.test(error.message)
      ? 'Falta crear la columna "categorias" en Supabase (corre el SQL que te pasé).'
      : 'No se pudo guardar: ' + error.message);
  } finally {
    $('guardar').disabled = false;
  }
});

/* ---------- Lista de trabajos ---------- */
function editar(p) {
  limpiar();
  editando = p;
  ['cliente', 'titulo', 'descripcion'].forEach(c => { $(c).value = p[c]; });
  const suyas = categoriasDe(p);
  document.querySelectorAll('#categorias-check input').forEach(i => { i.checked = suyas.includes(i.value); });
  $('etiquetas').value = p.etiquetas.join(', ');
  $('visible').checked = p.visible;
  galerias.compu.fotos = p.imagenes.map(ruta => ({ ruta }));
  galerias.movil.fotos = (p.imagenes_movil || []).map(ruta => ({ ruta }));
  $('tiene-movil').checked = galerias.movil.fotos.length > 0;
  $('portada-movil').checked = !!p.portada_movil;
  actualizarMovil();
  $('form-titulo').textContent = 'Editar trabajo';
  $('cancelar').textContent = 'Cancelar edición';
  avisar('');
  listas().forEach(pintarMiniaturas);
  mostrar('vista-form');
  window.scrollTo(0, 0);
}

async function borrar(p) {
  if (!await confirmar(`¿Borrar "${p.titulo}"? No se puede deshacer.`)) return;
  const { error } = await db.from('proyectos').delete().eq('id', p.id).select().single();
  if (error) return avisar('No se pudo borrar: ' + error.message);
  const rutas = [...p.imagenes, ...(p.imagenes_movil || [])];
  if (rutas.length) await bucket().remove(rutas);
  if (editando?.id === p.id) limpiar();
  cargar();
}

function pintarLista() {
  const texto = $('buscar').value.toLowerCase();
  const filas = proyectos
    .filter(p => `${p.titulo} ${p.cliente}`.toLowerCase().includes(texto))
    .map(p => {
      const li = crear('li');
      const mini = crear(p.imagenes[0] ? 'img' : 'div', 'mini');
      if (p.imagenes[0]) { mini.src = urlImagen(p.imagenes[0]); mini.alt = ''; }
      const nombre = crear('span', '', `${p.titulo} · ${p.cliente}`);
      nombre.append(crear('small', '', p.visible ? 'Publicado' : 'Oculto'));
      li.append(mini, nombre, boton('Editar', () => editar(p)), boton('Borrar', () => borrar(p)));
      return li;
    });
  $('lista').replaceChildren(...filas);
}
$('buscar').addEventListener('input', pintarLista);

/* ---------- Categorías ---------- */
function pintarCategorias() {
  const marcadas = leerCategorias();
  $('categorias-check').replaceChildren(...categorias.map(c => {
    const opcion = crear('label', 'opcion');
    const casilla = crear('input');
    casilla.type = 'checkbox';
    casilla.value = c.slug;
    casilla.checked = marcadas.includes(c.slug);
    opcion.append(casilla, crear('span', '', c.nombre));
    return opcion;
  }));

  $('lista-categorias').replaceChildren(...categorias.map(c => {
    const li = crear('li');
    li.append(crear('span', '', c.nombre), boton('Borrar', async () => {
      if (proyectos.some(p => categoriasDe(p).includes(c.slug)))
        return avisar('Primero cambia de categoría los trabajos que la usan.');
      if (!await confirmar(`¿Borrar la categoría "${c.nombre}"?`)) return;
      const { error } = await db.from('categorias').delete().eq('slug', c.slug);
      if (error) return avisar('No se pudo borrar: ' + error.message);
      avisar('');
      cargar();
    }));
    return li;
  }));
}

$('form-categoria').addEventListener('submit', async e => {
  e.preventDefault();
  const nombre = $('nueva-categoria').value.trim();
  const slug = nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug || slug === 'todos') return avisar('Usa otro nombre.');
  const { error } = await db.from('categorias').insert({ slug, nombre });
  if (error) return avisar(error.code === '23505' ? 'Esa categoría ya existe.' : error.message);
  e.target.reset();
  avisar('Categoría agregada.');
  cargar();
});

revisarSesion();

/* ---------- Mensajes ---------- */
const CORREO_CMC = 'cmcinnovation.contacto@gmail.com';

async function cargarMensajes() {
  const { data, error } = await db.from('mensajes')
    .select('id, creado, nombre, email, mensaje, estado').order('creado', { ascending: false }).limit(200);
  if (error) return avisar('No se pudieron cargar los mensajes: ' + error.message);

  const filas = data.map(m => {
    const li = crear('li', 'mensaje ' + m.estado);
    const responder = crear('a', 'filtro', 'Responder');
    responder.href = 'https://mail.google.com/mail/?' + new URLSearchParams({
      view: 'cm', fs: '1', authuser: CORREO_CMC, to: m.email, su: 'Tu mensaje a CMC Innovation'
    });
    responder.target = '_blank';
    responder.rel = 'noopener noreferrer';

    const acciones = crear('div', 'mensaje-acciones');
    acciones.append(responder);
    [['leido', 'Marcar leído'], ['respondido', 'Marcar respondido']].forEach(([estado, texto]) =>
      {
      const b = boton(texto, async () => {
        const r = await db.from('mensajes').update({ estado }).eq('id', m.id);
        if (r.error) return avisar('No se pudo actualizar.');
        cargarMensajes();
      });
      if (m.estado === estado) { b.classList.add('activo'); b.textContent = '✓ ' + estado.replace('leido', 'leído'); }
      acciones.append(b);
    });
    acciones.append(boton('Borrar', async () => {
      if (!await confirmar('¿Borrar este mensaje? No se puede deshacer.')) return;
      const r = await db.from('mensajes').delete().eq('id', m.id);
      if (r.error) return avisar('No se pudo borrar.');
      cargarMensajes();
    }));

    li.append(
      crear('strong', '', `${m.nombre} · ${m.email}`),
      crear('small', '', new Date(m.creado).toLocaleString('es-MX')),
      crear('span', 'estado', { nuevo: '● Nuevo', leido: '✓ Leído', respondido: '✓✓ Respondido' }[m.estado]),
      crear('p', '', m.mensaje), acciones);
    return li;
  });
  $('lista-mensajes').replaceChildren(...(filas.length ? filas : [crear('li', '', 'Aún no hay mensajes.')]));
}
document.querySelector('[data-vista="vista-mensajes"]').addEventListener('click', cargarMensajes);