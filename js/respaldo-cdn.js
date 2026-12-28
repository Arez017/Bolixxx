// Si el primer servidor no entregó la librería de Supabase, la pide a otro antes de seguir.
if (!window.supabase) {
  document.write('<script src="https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js"><\/script>');
}
