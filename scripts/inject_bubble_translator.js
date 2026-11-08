const fs = require('fs');
const path = require('path');

const indexPath = path.join(__dirname, '..', 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

// 1. Inyectar <script src="js/config.js"></script> en index.html
if (!html.includes('src="js/config.js"')) {
  html = html.replace('<script src="master_data.js"></script>', '<script src="js/config.js"></script>\r\n<script src="master_data.js"></script>');
  console.log('1. Inyectado script js/config.js en index.html');
}

// 2. Inyectar link en headerMobileDropdown
const dropdownItemHtml = `  <!-- Enlace Rápido: English Bubble Translator (Beta) -->
  <a id="headerDropdownBubbleLink"
     href="https://www.mediafire.com/file/irae6va9g1eonr9/english-bubble-translator-latest.apk/file"
     target="_blank"
     rel="noopener noreferrer"
     data-external-app="bubbleTranslator"
     onclick="closeHeaderMobileDropdown(); if(typeof window.downloadExternalApp==='function') window.downloadExternalApp('bubbleTranslator');"
     class="flex items-center justify-between px-3 py-2.5 rounded-xl bg-gradient-to-r from-cyan-950/60 to-slate-900 border border-cyan-500/40 hover:border-cyan-400 text-cyan-300 font-semibold transition text-left cursor-pointer group">
    <div class="flex items-center gap-2.5">
      <span class="text-base group-hover:scale-110 transition-transform">🫧</span>
      <div class="flex flex-col">
        <div class="flex items-center gap-1.5">
          <span class="font-bold text-white text-xs">Bubble Translator</span>
          <span data-external-badge="bubbleTranslator" class="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 font-black text-[8px] uppercase tracking-wider">BETA</span>
        </div>
        <span class="text-[10px] text-cyan-200/80">Traductor Flotante con IA</span>
      </div>
    </div>
    <span class="text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/30">APK 📥</span>
  </a>`;

if (!html.includes('id="headerDropdownBubbleLink"')) {
  html = html.replace('<div class="h-px bg-white/10 my-0.5"></div>', `${dropdownItemHtml}\r\n  <div class="h-px bg-white/10 my-0.5"></div>`);
  console.log('2. Inyectado acceso rápido en headerMobileDropdown');
}

// 3. Inyectar tarjeta promocional moderna en #view-home (Dashboard Principal)
const promoCardHtml = `
<!-- ================= SECCIÓN HERRAMIENTAS EXTRA & APP COMPLEMENTARIA ================= -->
<div id="promoBubbleTranslatorCard" class="w-full max-w-xl mt-4 sm:mt-5 mb-2 z-10 px-1">
  <div class="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900/95 via-cyan-950/40 to-slate-900/95 border-2 border-cyan-500/40 p-4 sm:p-5 shadow-2xl backdrop-blur-xl flex flex-col sm:flex-row items-center justify-between gap-4 group hover:border-cyan-400/80 transition-all duration-300">
    <!-- Resplandor decorativo ambiental -->
    <div class="absolute -top-12 -right-12 w-32 h-32 bg-cyan-500/20 rounded-full blur-2xl pointer-events-none group-hover:scale-125 transition-transform duration-500"></div>
    <div class="absolute -bottom-10 -left-10 w-28 h-28 bg-indigo-500/15 rounded-full blur-2xl pointer-events-none"></div>

    <div class="flex items-center sm:items-start gap-3.5 text-center sm:text-left w-full sm:w-auto">
      <div class="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-tr from-cyan-500 via-sky-400 to-indigo-600 p-0.5 shadow-xl shadow-cyan-500/30 flex-shrink-0 group-hover:scale-105 transition-transform duration-300">
        <div class="w-full h-full rounded-[14px] bg-slate-950 flex items-center justify-center text-2xl sm:text-3xl relative overflow-hidden">
          <span class="animate-pulse">🫧</span>
          <div class="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-400 animate-ping"></div>
        </div>
      </div>

      <div class="flex-1 min-w-0">
        <div class="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1">
          <span class="text-[11px] font-black uppercase tracking-wider text-cyan-400">¡Mejora tu inglés en cualquier app!</span>
          <span data-external-badge="bubbleTranslator" class="px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-black text-[9px] uppercase tracking-wider shadow-sm animate-pulse">BETA</span>
        </div>
        <h4 class="text-base sm:text-lg font-black text-white group-hover:text-cyan-200 transition-colors tracking-tight">
          English Bubble Translator
        </h4>
        <p class="text-xs text-slate-300 mt-1 leading-relaxed max-w-sm">
          Traduce al instante sobre cualquier aplicación con nuestra burbuja flotante impulsada por IA.
        </p>
      </div>
    </div>

    <!-- Botón CTA de Descarga APK -->
    <div class="flex-shrink-0 w-full sm:w-auto flex flex-col items-center sm:items-end gap-1.5">
      <a id="btnDownloadBubbleApk"
         href="https://www.mediafire.com/file/irae6va9g1eonr9/english-bubble-translator-latest.apk/file"
         target="_blank"
         rel="noopener noreferrer"
         data-external-app="bubbleTranslator"
         onclick="if(typeof window.downloadExternalApp==='function') window.downloadExternalApp('bubbleTranslator');"
         class="w-full sm:w-auto px-5 py-2.5 sm:py-3 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-black text-xs sm:text-sm shadow-xl shadow-emerald-500/25 transition-all duration-200 active:scale-95 cursor-pointer flex items-center justify-center gap-2 border border-emerald-300/60">
        <!-- Icono Android SVG -->
        <svg class="w-4 h-4 text-slate-950 fill-current" viewBox="0 0 24 24">
          <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-1.0003 0-.5516.4482-1.0002.9993-1.0002.5516 0 .9998.4486.9998 1.0002 0 .5517-.4482 1.0003-.9998 1.0003m-11.046 0c-.5511 0-.9993-.4486-.9993-1.0003 0-.5516.4482-1.0002.9993-1.0002.5516 0 .9998.4486.9998 1.0002 0 .5517-.4482 1.0003-.9998 1.0003m11.4045-6.02l1.9973-3.4592a.416.416 0 00-.1521-.5676.416.416 0 00-.5676.1521l-2.0223 3.503C15.5902 8.411 13.8559 8.125 12 8.125c-1.856 0-3.5903.286-5.1368.8247L4.841 5.4467a.4161.4161 0 00-.5677-.1521.4157.4157 0 00-.1521.5676l1.9974 3.4592C2.689 11.233.375 14.887.375 19.125h23.25c0-4.238-2.314-7.892-5.7435-9.8036"/>
        </svg>
        <span>Descargar APK</span>
        <span class="text-xs">📥</span>
      </a>
      <span data-external-version="bubbleTranslator" class="text-[10px] font-mono text-cyan-300/80 text-center sm:text-right">Android (APK) • Versión Beta</span>
    </div>
  </div>
</div>
`;

// Insertar justo antes del cierre de #view-home
const targetDotsClosing = `<span id="coverDot-9" onclick="window.goToPortal(9)" class="carousel-dot w-2.5 h-2.5 rounded-full bg-slate-600 transition-all duration-300 cursor-pointer"></span>\r\n</div>`;
const targetDotsClosingLF = `<span id="coverDot-9" onclick="window.goToPortal(9)" class="carousel-dot w-2.5 h-2.5 rounded-full bg-slate-600 transition-all duration-300 cursor-pointer"></span>\n</div>`;

if (!html.includes('id="promoBubbleTranslatorCard"')) {
  if (html.includes(targetDotsClosing)) {
    html = html.replace(targetDotsClosing, `${targetDotsClosing}\r\n${promoCardHtml}`);
    console.log('3. Inyectada tarjeta promocional en #view-home (CRLF)');
  } else if (html.includes(targetDotsClosingLF)) {
    html = html.replace(targetDotsClosingLF, `${targetDotsClosingLF}\n${promoCardHtml}`);
    console.log('3. Inyectada tarjeta promocional en #view-home (LF)');
  } else {
    console.warn('No se encontró el punto exacto de inserción para la tarjeta promocional');
  }
}

fs.writeFileSync(indexPath, html, 'utf8');
console.log('index.html actualizado exitosamente.');

// 4. Actualizar CSS para permitir scroll suave en #view-home si la pantalla es pequeña
['css/style.css', 'css/styles.css'].forEach(cssFile => {
  const cssPath = path.join(__dirname, '..', cssFile);
  if (fs.existsSync(cssPath)) {
    let css = fs.readFileSync(cssPath, 'utf8');
    // Cambiar overflow: hidden a overflow-y: auto en #view-home
    const targetOverflow = '#hub-view, #view-home, .hub-container {\r\n  display: flex !important;\r\n  flex-direction: column !important;\r\n  justify-content: center !important;\r\n  align-items: center !important;\r\n  min-height: 100vh !important;\r\n  width: 100% !important;\r\n  overflow: hidden !important;';
    const replaceOverflow = '#hub-view, #view-home, .hub-container {\r\n  display: flex !important;\r\n  flex-direction: column !important;\r\n  justify-content: center !important;\r\n  align-items: center !important;\r\n  min-height: 100vh !important;\r\n  width: 100% !important;\r\n  overflow-x: hidden !important;\r\n  overflow-y: auto !important;';
    
    if (css.includes(targetOverflow)) {
      css = css.replace(targetOverflow, replaceOverflow);
      fs.writeFileSync(cssPath, css, 'utf8');
      console.log(`4. CSS actualizado en ${cssFile} para scroll responsivo en hub`);
    }
  }
});
