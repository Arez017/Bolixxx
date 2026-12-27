// ============================================================
// BOLÍX · CONFIGURACIÓN — lo único que normalmente vas a tocar
// ============================================================
window.BOLIX = {
  // Esta clave es pública por diseño (sb_publishable_…). La que NUNCA va aquí es la "secret" / "service_role".
  supabaseUrl: 'https://txpexkgtolpynuezlxig.supabase.co',
  supabaseKey: 'sb_publishable_ZX11AzHKipKUwiuW9Q5G3Q_43AGgL9w',

  categorias: ['Vlogs', 'Música', 'Gaming', 'Comedia', 'Tutoriales', 'Tendencias'],

  maxVideoMB: 50,   // tope por archivo del plan gratis de Supabase
  maxImagenMB: 3,
  porPagina: 24,    // videos que se cargan por tanda

  // Súbelo cuando cambies Términos o Privacidad: el aviso vuelve a salirles a todos.
  versionTerminos: '2',

  // Publicidad. Vacío = no se muestra nada. Cuando tengas tu enlace de afiliado,
  // guarda el banner en la carpeta img/ y agrega una línea así:
  // { texto: 'Amazon', enlace: 'https://www.amazon.com/?tag=TU-ID', imagen: 'img/amazon.png' },
  anuncios: []
};
