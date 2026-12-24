document.addEventListener('DOMContentLoaded', () => {
  
  // 1. Efecto del Navbar al hacer scroll
  const navbar = document.getElementById('navbar');
  window.addEventListener('scroll', () => {
    if (window.scrollY > 50) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }
  });

  // 2. Menú móvil
  const menuBtn = document.getElementById('menu-btn');
  const navLinks = document.getElementById('nav-links');

  menuBtn.addEventListener('click', () => {
    navLinks.classList.toggle('open');
  });

  navLinks.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
      navLinks.classList.remove('open');
    });
  });

  // 3. Los filtros del portafolio se manejan en proyectos.js (cada trabajo puede tener varias categorías)

  // 4. Scroll Spy (Resaltar enlace activo)
  const secciones = document.querySelectorAll('section[id]');
  const enlacesNavegacion = document.querySelectorAll('.nav-link');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        enlacesNavegacion.forEach(enlace => enlace.classList.remove('active'));
        const id = entry.target.getAttribute('id');
        const enlaceActivo = document.querySelector(`.nav-link[href="#${id}"]`);
        if (enlaceActivo) {
          enlaceActivo.classList.add('active');
        }
      }
    });
  }, { rootMargin: '-40% 0px -55% 0px' });

  secciones.forEach(seccion => observer.observe(seccion));

  // 5. Animación de aparición al hacer scroll (Reveal)
  const reveals = document.querySelectorAll('.reveal');
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('active');
      }
    });
  }, { threshold: 0 });

  reveals.forEach(reveal => revealObserver.observe(reveal));

  // 6. Carrusel infinito: duplica la lista de tecnologías
  const marquee = document.querySelector('.marquee');
  if (marquee) {
    const copia = marquee.querySelector('.marquee-content').cloneNode(true);
    copia.setAttribute('aria-hidden', 'true');
    marquee.appendChild(copia);
  }

  // 7. Videos de fondo: se cargan al acercarse y se pausan fuera de pantalla
  const videos = document.querySelectorAll('.fondo-video');
  const ahorro = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData;
  if (ahorro) {
    videos.forEach(v => v.remove()); // sin movimiento / ahorro de datos: queda el fondo con degradado
  } else {
    const vigilante = new IntersectionObserver(entries => {
      entries.forEach(({ target: v, isIntersecting }) => {
        if (!isIntersecting) return v.pause();
        if (!v.src) v.src = v.dataset.src;
        v.play().catch(() => {});
      });
    }, { rootMargin: '200px' });
    videos.forEach(v => {
      v.muted = true;
      v.addEventListener('playing', () => v.classList.add('listo')); // aparece con fundido
      v.addEventListener('error', () => v.remove());                  // si falta el archivo, no pasa nada
      vigilante.observe(v);
    });
  }

});

// Envía el formulario de contacto a la función "enviar-mensaje"
(() => {
  const form = document.querySelector('#contacto .contact-form');
  const aviso = document.getElementById('contacto-aviso');
  const boton = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(form));
    datos.token = datos['cf-turnstile-response'];
    if (!datos.token) { aviso.textContent = 'Espera a que termine la verificación.'; return; }
    boton.disabled = true;
    aviso.textContent = 'Enviando...';
    const { error } = await db.functions.invoke('smooth-handler', { body: datos });
    if (error) {
      const detalle = await error.context?.json?.().catch(() => null);
      aviso.textContent = detalle?.error || 'No se pudo enviar. Intenta más tarde.';
    } else {
      form.reset();
      aviso.textContent = '¡Mensaje enviado! Te responderemos pronto.';
    }
    window.turnstile?.reset();
    boton.disabled = false;
  });
})();
