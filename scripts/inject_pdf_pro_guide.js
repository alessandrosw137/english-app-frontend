const fs = require('fs');
const path = require('path');

const pdfGenPath = path.join(__dirname, '..', 'js', 'pdf-generator.js');
let code = fs.readFileSync(pdfGenPath, 'utf8');

const marker = '  // ========================================================\r\n  // 6. EXPORTACIONES GLOBALES';
const markerLF = '  // ========================================================\n  // 6. EXPORTACIONES GLOBALES';

let splitIdx = code.indexOf(marker);
if (splitIdx === -1) {
  splitIdx = code.indexOf(markerLF);
}

if (splitIdx === -1) {
  console.error('No se encontró el marcador de exportaciones en js/pdf-generator.js');
  process.exit(1);
}

const beforeExports = code.slice(0, splitIdx);

const proCode = `  // ========================================================
  // 6. GENERADOR DE GUÍA MAESTRA OFICIAL PRO (PDF)
  // ========================================================
  function downloadMasterGuiaProPDF() {
    if (typeof window.showFloatingToast === 'function') {
      window.showFloatingToast('Generando Guía PRO en PDF...', '📘');
    }

    const dict = getDictionarySync();
    let moduleList = [];

    if (dict && Array.isArray(dict.modules) && dict.modules.length > 0) {
      moduleList = dict.modules;
    } else if (dict && typeof dict.modules === 'object' && Object.keys(dict.modules).length > 0) {
      moduleList = Object.keys(dict.modules).map(function(k, idx) {
        const m = dict.modules[k];
        return {
          id: idx + 1,
          key: k,
          title: m.title || k,
          level: m.level || 'A1-B2',
          category: m.category || 'General',
          words: m.items || m.words || []
        };
      });
    }

    if (!moduleList || moduleList.length === 0) {
      const offMods = window.OFFICIAL_LEARNING_MODULES || [];
      moduleList = offMods.map(function(m) {
        const masterMod = (window.MASTER_MODULES_DATA && (window.MASTER_MODULES_DATA[m.key] || window.MASTER_MODULES_DATA[m.id])) || {};
        return {
          id: m.id,
          key: m.key,
          title: m.title,
          level: m.level,
          category: m.pureCategory || masterMod.category || 'General',
          words: masterMod.items || []
        };
      });
    }

    const filename = 'MasterENG_Guia_PRO.pdf';
    const todayStr = new Date().toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });

    let globalCount = 0;
    const tableBody = [];

    moduleList.forEach(function(mod, modIdx) {
      const words = Array.isArray(mod.words) ? mod.words : (Array.isArray(mod.items) ? mod.items : []);
      const sortedWords = words.slice().sort(function(a, b) {
        const wA = (a.word || a.term || '').trim();
        const wB = (b.word || b.term || '').trim();
        return wA.localeCompare(wB, 'en', { sensitivity: 'base' });
      });

      const modNum = mod.id || (modIdx + 1);
      const modTitleStr = sanitizeTextForPdf(mod.title || ('Módulo ' + modNum));
      const modLevelStr = sanitizeTextForPdf(mod.level || 'A1-C2');

      // Fila de encabezado de sección de módulo con estilo PRO
      tableBody.push([{
        content: 'MÓDULO ' + String(modNum).padStart(2, '0') + ': ' + modTitleStr.toUpperCase() + '  •  NIVEL ' + modLevelStr + ' (' + sortedWords.length + ' términos)',
        colSpan: 6,
        styles: {
          fillColor: [30, 27, 75], // Morado / Índigo oscuro PRO (#1e1b4b)
          textColor: [245, 158, 11], // Dorado ámbar (#f59e0b)
          fontStyle: 'bold',
          fontSize: 8.5,
          halign: 'left',
          cellPadding: 3
        }
      }]);

      sortedWords.forEach(function(item) {
        globalCount++;
        const numStr = '#' + String(globalCount).padStart(3, '0');
        const wordStr = sanitizeTextForPdf(item.word || item.term || '');
        const ipaStr = sanitizeIpaForPdf(item.ipa || item.pron || '');
        const catStr = sanitizeTextForPdf(item.category || mod.category || 'Vocab');
        const transStr = sanitizeTextForPdf(item.translation || item.meaning || '');
        const exStr = sanitizeTextForPdf(item.example ? '"' + item.example + '"' : '');
        tableBody.push([numStr, wordStr, ipaStr, catStr, transStr, exStr]);
      });
    });

    // 1. GENERACIÓN CON JSPDF + AUTO-TABLE
    if (window.jspdf && window.jspdf.jsPDF) {
      try {
        const doc = new window.jspdf.jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4'
        });

        if (typeof doc.autoTable === 'function') {
          doc.autoTable({
            head: [['#', 'Término en Inglés', 'Fonética (IPA)', 'Categoría', 'Traducción al Español', 'Ejemplo de Uso Real']],
            body: tableBody,
            startY: 40,
            margin: { top: 38, bottom: 20, left: 10, right: 10 },
            theme: 'striped',
            styles: {
              font: 'helvetica',
              fontSize: 7,
              cellPadding: 2.2,
              overflow: 'linebreak',
              textColor: [30, 41, 59],
              valign: 'middle'
            },
            headStyles: {
              fillColor: [15, 23, 42], // Slate 900
              textColor: [245, 158, 11], // Dorado #f59e0b
              fontStyle: 'bold',
              fontSize: 7.5,
              halign: 'left'
            },
            alternateRowStyles: {
              fillColor: [248, 250, 252] // Zebra striping
            },
            columnStyles: {
              0: { cellWidth: 10, halign: 'center', fontStyle: 'bold', textColor: [217, 119, 6] },
              1: { cellWidth: 32, fontStyle: 'bold', textColor: [15, 23, 42] },
              2: { cellWidth: 26, textColor: [3, 105, 161] },
              3: { cellWidth: 22, fontStyle: 'bold', textColor: [124, 58, 237] }, // Púrpura categoría
              4: { cellWidth: 46, textColor: [30, 41, 59] },
              5: { cellWidth: 54, fontStyle: 'italic', textColor: [71, 85, 105] }
            },
            didDrawPage: function(data) {
              const pageNumber = data.pageNumber;
              const isFirst = (pageNumber === 1);

              // 1. ENCABEZADO CORPORATIVO PRO (Fondo Slate 900 + Borde Dorado)
              const headerHeight = isFirst ? 34 : 20;
              doc.setFillColor(15, 23, 42); // #0F172A
              doc.rect(0, 0, 210, headerHeight, 'F');

              // Barra acento dorada (#F59E0B)
              doc.setFillColor(245, 158, 11);
              doc.rect(0, headerHeight, 210, 1.6, 'F');

              // Título oficial institucional
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(isFirst ? 12.5 : 9.5);
              doc.setTextColor(245, 158, 11); // Dorado
              doc.text('MasterENG Academy • GUÍA OFICIAL PRO DE ESTUDIO (OFFLINE)', 10, isFirst ? 10.5 : 8);

              // Subtítulo descriptivo
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(isFirst ? 9 : 8);
              doc.setTextColor(255, 255, 255);
              doc.text('Compendio Maestro de Vocabulario, Gramática y Expresiones Nativas A1-C2', 10, isFirst ? 18 : 14.5);

              // Metadatos extendidos (solo primera página)
              if (isFirst) {
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(7.5);
                doc.setTextColor(203, 213, 225);
                const metaStr = sanitizeTextForPdf('Total: ' + moduleList.length + ' Módulos Oficiales   |   ' + globalCount + ' Términos   |   Fecha: ' + todayStr + '   |   Autor: Wilberth Alessandro Molina Cutz');
                doc.text(metaStr, 10, 25);

                doc.setFont('helvetica', 'italic');
                doc.setFontSize(7);
                doc.setTextColor(245, 158, 11);
                doc.text('Todo el vocabulario y tópicos en un solo documento para estudiar offline.', 10, 31);
              }

              // 2. PIE DE PÁGINA FORMAL CON LÍNEA DORADA
              const pageY = 286;
              doc.setDrawColor(245, 158, 11);
              doc.setLineWidth(0.3);
              doc.line(10, pageY, 200, pageY);

              doc.setFont('helvetica', 'normal');
              doc.setFontSize(7);
              doc.setTextColor(100, 116, 139);
              doc.text('MasterENG Academy • Edición PRO Offline • Uso Personal y Académico', 10, pageY + 4);
            }
          });

          // Paginación al pie: "Página X de Y • MasterENG Academy PRO"
          const totalPages = doc.internal.getNumberOfPages();
          for (let p = 1; p <= totalPages; p++) {
            doc.setPage(p);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7);
            doc.setTextColor(100, 116, 139);
            const pageStr = 'Página ' + p + ' de ' + totalPages + ' • MasterENG Academy PRO';
            doc.text(pageStr, 200, 290, { align: 'right' });
          }

          const pdfBlob = doc.output('blob');
          triggerBlobDownload(pdfBlob, filename);
          if (typeof window.showFloatingToast === 'function') {
            window.showFloatingToast('¡Guía PRO descargada con éxito! 📘', '✨');
          }
          return pdfBlob;
        }
      } catch (err) {
        console.error('[PDF-GENERATOR] Error generando Guía PRO con jsPDF:', err);
      }
    }

    // Fallback nativo binario %PDF-1.4
    console.warn('[PDF-GENERATOR] Usando generador binario de emergencia para Guía PRO');
    const flatWords = [];
    moduleList.forEach(function(m) {
      const items = m.words || m.items || [];
      items.forEach(function(i) { flatWords.push(i); });
    });
    const fallbackBlob = generateSimpleBinaryPdf({ title: 'Guía Oficial PRO de Estudio', level: 'A1-C2' }, flatWords, filename, todayStr);
    triggerBlobDownload(fallbackBlob, filename);
    return fallbackBlob;
  }

  // ========================================================
  // 7. EXPORTACIONES GLOBALES
  // ========================================================
  window.PDF_GENERATOR = {
    loadDictionaryAsync: loadDictionaryAsync,
    getDictionarySync: getDictionarySync,
    generateModulePdf: generateModulePdf,
    downloadMasterGuiaProPDF: downloadMasterGuiaProPDF,
    speakGlossaryWord: speakGlossaryWord,
    triggerBlobDownload: triggerBlobDownload
  };

  window.downloadActiveGlossaryPdf = function(modIdOrKey) {
    const key = modIdOrKey || window.activeGlossaryModuleKey || 1;
    return generateModulePdf(key);
  };

  window.downloadModuleGlossaryPdf = window.downloadActiveGlossaryPdf;
  window.downloadMasterGuiaProPDF = downloadMasterGuiaProPDF;
  window.downloadGuiaProPDF = downloadMasterGuiaProPDF;
  window.speakGlossaryWord = speakGlossaryWord;

})(typeof window !== 'undefined' ? window : global);
`;

const updatedCode = beforeExports + proCode;
fs.writeFileSync(pdfGenPath, updatedCode, 'utf8');
console.log('js/pdf-generator.js actualizado exitosamente con downloadMasterGuiaProPDF.');
