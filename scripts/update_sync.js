const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, 'sync_tri_directories.js');
let content = fs.readFileSync(file, 'utf8');
if (!content.includes("'js/config.js'")) {
  content = content.replace("'js/app.js'", "'js/config.js',\r\n  'js/app.js'");
  fs.writeFileSync(file, content, 'utf8');
  console.log('Added js/config.js to sync_tri_directories.js');
} else {
  console.log('Already includes js/config.js');
}
