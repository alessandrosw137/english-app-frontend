const fs = require('fs');
const path = require('path');

// Keep css/styles.css synchronized with css/style.css (copying newer to older)
const styleSrc = path.join(__dirname, '..', 'css', 'style.css');
const stylesAlias = path.join(__dirname, '..', 'css', 'styles.css');
if (fs.existsSync(stylesAlias) && fs.existsSync(styleSrc)) {
  if (fs.statSync(stylesAlias).mtimeMs >= fs.statSync(styleSrc).mtimeMs) {
    fs.copyFileSync(stylesAlias, styleSrc);
  } else {
    fs.copyFileSync(styleSrc, stylesAlias);
  }
} else if (fs.existsSync(stylesAlias)) {
  fs.copyFileSync(stylesAlias, styleSrc);
} else if (fs.existsSync(styleSrc)) {
  fs.copyFileSync(styleSrc, stylesAlias);
}

const filesToSync = [
  'index.html',
  'offline.html',
  'delete-account.html',
  'privacy.html',
  'terms.html',
  '.well-known/assetlinks.json',
  'master_data.js',
  'css/style.css',
  'css/styles.css',
  'css/pet_profile.css',
  'css/soccer_tactics.css',
  'css/culinary_studio.css',
  'tailwind.js',
  'three.min.js',
  'js/config.js',
  'js/app.js',
  'js/world3d.js',
  'js/world3d_nature_space.js',
  'js/world3d_dating_hotel.js',
  'js/world3d_market_rest.js',
  'js/world3d_dictionaries.js',
  'js/karaoke.js',
  'js/jest_game.js',
  'js/social_chat.js',
  'js/onboarding_tour.js',
  'js/bubble_translator_portal.js',
  'js/pdf-generator.js',
  'js/pet_minigames_2d.js',
  'js/pet_engine_2d.js',
  'js/pet_sanctuary.js',
  'js/profile_social.js',
  'js/soccer_tactics_3d.js',
  'js/asset_download_manager.js',
  'js/culinary_databank.js',
  'js/culinary_studio_2d.js',
  'images/app_hero_logo.jpg',
  'images/app_hero_logo.svg',
  'images/ai_tutor_mascot.jpg',
  'images/ai_tutor_mascot.svg',
  'images/portal_learning_path.jpg',
  'images/portal_learning_path.svg',
  'images/portal_music.jpg',
  'images/portal_music.svg',
  'images/portal_tutor.jpg',
  'images/portal_stories.jpg',
  'images/portal_stories.svg',
  'images/portal_worldtour.jpg',
  'images/portal_worldtour.svg',
  'images/portal_jest.jpg',
  'images/portal_social.jpg',
  'images/portal_pets.jpg',
  'images/portal_soccer.jpg',
  'images/portal_culinary.jpg',
  'images/world_house.jpg',
  'images/world_supermarket.jpg',
  'images/world_restaurant.jpg',
  'images/world_hotel.jpg',
  'images/world_dating.jpg',
  'images/world_garden.jpg',
  'images/world_space.jpg',
  'images/story_boy_cried_wolf.svg',
  'images/story_goldilocks.jpg',
  'images/story_red_riding_hood.jpg',
  'images/story_three_little_pigs.jpg',
  'images/story_tortoise_hare.jpg',
  'images/story_ugly_duckling.jpg',
  'images/module_affixes_morphology.svg',
  'images/module_compound_words.svg',
  'images/module_connectors.svg',
  'images/module_everyday_actions.svg',
  'images/module_grammar_path.svg',
  'images/module_internet_slang.svg',
  'images/module_phrasal_verbs.svg',
  'images/module_professional_english.svg',
  'images/module_social_dating.svg',
  'images/module_toefl_simulator.svg',
  'manifest.json',
  'data/dictionary.json',
  'sw.js',
  'icon.png',
  'icon-512.png',
  'assets/models/manifest.json',
  'assets/models/worlds/house.glb',
  'assets/models/worlds/supermarket.glb',
  'assets/models/worlds/restaurant.glb',
  'assets/models/worlds/hotel.glb',
  'assets/models/worlds/dating.glb',
  'assets/models/worlds/garden.glb',
  'assets/models/worlds/space.glb',
  'assets/models/soccer/soccer_pack.glb',
  'assets/models/hedbanz/hedbanz_pack.glb'
];

const targets = [
  path.join(__dirname, '..', 'public'),
  path.join(__dirname, '..', 'app', 'src', 'main', 'assets')
];

const subDir = path.join(__dirname, '..', 'ENGLISH-');
if (fs.existsSync(subDir)) {
  targets.push(subDir);
}

targets.forEach(targetDir => {
  filesToSync.forEach(file => {
    const src = path.join(__dirname, '..', file);
    if (!fs.existsSync(src)) return;
    const dest = path.join(targetDir, file);
    const destDir = path.dirname(dest);
    if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(src, dest);
    console.log(`Copied ${file} -> ${dest}`);
  });
});

// Sincronizar directorio de audios hiperrealistas de vocabulario Kokoro TTS
const rootAudio = path.join(__dirname, '..', 'audio', 'vocab');
const publicAudio = path.join(__dirname, '..', 'public', 'audio', 'vocab');
const audioSrc = fs.existsSync(rootAudio) ? rootAudio : publicAudio;

if (fs.existsSync(audioSrc)) {
  const audioFiles = fs.readdirSync(audioSrc).filter(f => f.endsWith('.wav'));
  targets.forEach(targetDir => {
    const audioDest = path.join(targetDir, 'audio', 'vocab');
    if (!fs.existsSync(audioDest)) fs.mkdirSync(audioDest, { recursive: true });
    audioFiles.forEach(af => {
      const s = path.join(audioSrc, af);
      const d = path.join(audioDest, af);
      if (!fs.existsSync(d) || fs.statSync(s).size !== fs.statSync(d).size) {
        fs.copyFileSync(s, d);
      }
    });
  });
  console.log(`Synced ${audioFiles.length} Kokoro TTS audio files to target directories!`);
}

console.log('Tri-directory synchronization complete!');
