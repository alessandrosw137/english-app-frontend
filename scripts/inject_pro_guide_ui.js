const fs = require('fs');
const path = require('path');

const indexPath = path.join(__dirname, '..', 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

const proBannerHtml = `
<!-- ================= BANNER OFICIAL GUÍA PRO (PDF) ================= -->
<div class="pro-guide-banner mb-6 p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-purple-950/90 via-indigo-950/90 to-slate-900 border-2 border-amber-500/50 shadow-2xl flex flex-col md:flex-row items-center justify-between gap-4">
  <div class="flex items-center gap-3.5">
    <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 text-2xl shadow-lg shrink-0">
      📘
    </div>
    <div>
      <div class="flex items-center gap-2">
        <h3 class="text-base sm:text-lg font-black text-white tracking-tight">Guía Oficial de Estudio PRO</h3>
        <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-400 text-slate-950 shadow-sm">EDICIÓN PRO</span>
      </div>
      <p class="text-xs sm:text-sm text-purple-200/90 mt-0.5 font-medium">Todo el vocabulario y tópicos en un solo documento para estudiar offline.</p>
    </div>
  </div>
  <button type="button" id="btnDownloadGuiaProHeader" onclick="if(typeof window.downloadMasterGuiaProPDF==='function'){window.downloadMasterGuiaProPDF();}else if(typeof window.downloadActiveGlossaryPdf==='function'){window.downloadActiveGlossaryPdf();}else{alert('Cargando motor de PDF...');}"
    class="w-full md:w-auto px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-black text-xs sm:text-sm shadow-xl shadow-amber-500/25 transition-all duration-200 active:scale-95 cursor-pointer flex items-center justify-center gap-2 shrink-0 border border-amber-300/60">
    <span>📘</span>
    <span>Descargar Guía PRO (PDF)</span>
    <span>↓</span>
  </button>
</div>
`;

const proFooterBannerHtml = `
<!-- ================= FOOTER BANNER GUÍA PRO (PDF) ================= -->
<div class="pro-guide-footer-banner mt-6 mb-4 p-4 sm:p-5 rounded-3xl bg-slate-900/90 border border-amber-500/40 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
  <div class="flex items-center gap-3">
    <span class="text-3xl">📘</span>
    <div>
      <h4 class="text-sm sm:text-base font-extrabold text-white">¿Quieres estudiar todo el currículo offline?</h4>
      <p class="text-xs text-slate-400">Todo el vocabulario y tópicos en un solo documento para estudiar offline.</p>
    </div>
  </div>
  <button type="button" id="btnDownloadGuiaProFooter" onclick="if(typeof window.downloadMasterGuiaProPDF==='function'){window.downloadMasterGuiaProPDF();}else if(typeof window.downloadActiveGlossaryPdf==='function'){window.downloadActiveGlossaryPdf();}"
    class="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 font-black text-xs shadow-lg transition active:scale-95 cursor-pointer flex items-center justify-center gap-2 shrink-0">
    <span>📘 Descargar Guía PRO (PDF)</span>
  </button>
</div>
`;

if (!html.includes('id="btnDownloadGuiaProHeader"')) {
  // Insert before #learning-modules-grid
  html = html.replace('<div id="learning-modules-grid"', proBannerHtml + '\n<div id="learning-modules-grid"');
  console.log('Insertado banner PRO en cabecera de Learning Path');
}

if (!html.includes('id="btnDownloadGuiaProFooter"')) {
  // Insert before end of learning-path-view
  html = html.replace('<div id="learningModulesContainer" class="modules-grid hidden" style="display: none;"></div>', '<div id="learningModulesContainer" class="modules-grid hidden" style="display: none;"></div>\n' + proFooterBannerHtml);
  console.log('Insertado banner PRO en pie de Learning Path');
}

fs.writeFileSync(indexPath, html, 'utf8');
console.log('index.html actualizado exitosamente.');
