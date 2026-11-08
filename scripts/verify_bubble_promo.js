const fs = require('fs');
const path = require('path');
const config = require('../js/config.js');

console.log('EXTERNAL_APPS config:', config.EXTERNAL_APPS);

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const checks = [
  { label: 'Script js/config.js tag', test: html.includes('src="js/config.js"') },
  { label: 'Card container #promoBubbleTranslatorCard', test: html.includes('id="promoBubbleTranslatorCard"') },
  { label: 'App Name English Bubble Translator', test: html.includes('English Bubble Translator') },
  { label: 'Title ¡Mejora tu inglés en cualquier app!', test: html.includes('¡Mejora tu inglés en cualquier app!') },
  { label: 'Badge BETA', test: html.includes('BETA') },
  { label: 'Description', test: html.includes('Traduce al instante sobre cualquier aplicación con nuestra burbuja flotante impulsada por IA.') },
  { label: 'CTA Descargar APK', test: html.includes('Descargar APK') },
  { label: 'MediaFire APK Link', test: html.includes('https://www.mediafire.com/file/irae6va9g1eonr9/english-bubble-translator-latest.apk/file') },
  { label: 'target=_blank', test: html.includes('target="_blank"') },
  { label: 'headerDropdownBubbleLink', test: html.includes('id="headerDropdownBubbleLink"') }
];

let allPassed = true;
checks.forEach(c => {
  if (c.test) {
    console.log('✓ PASS:', c.label);
  } else {
    console.error('✗ FAIL:', c.label);
    allPassed = false;
  }
});

if (allPassed) {
  console.log('\n>>> TODOS LOS CRITERIOS DE VERIFICACIÓN PASARON EXITOSAMENTE! <<<');
} else {
  process.exit(1);
}
