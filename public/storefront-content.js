const scene=(id,label,prefix,line1,line2,intro,desktop=id+'.webp',mobile=desktop)=>({
  id,label,keys:['feature'+({arena:'Sport',cinema:'Film',city:'World',tv:'TV',desert:'Docs',culture:'Culture'})[id],
    prefix+'Line1',prefix+'Line2',prefix+'Hero'],
  english:[label,line1,line2,intro],desktop:'/media/'+desktop,mobile:'/media/'+mobile,
});
export const homeScenes=[
  scene('arena','Live sport','sport','Big nights.','Bigger screens.',
    'The atmosphere of match day, the comfort of home. Explore flexible TV passes for the screens you already own.','arena-hero-v2.webp','arena-mobile-v2.webp'),
  scene('cinema','Film & series','film','Press play.','Stay in tonight.',
    'Make room for movie nights and stories worth coming back to. Explore what’s available in your region.'),
  scene('city','International TV','world','Go further.','Feel closer.',
    'Find entertainment from beyond your usual lineup. Ask our team about programming in your language and region.','city-hero-v1.webp','city-member-v1.webp'),
  scene('tv','Live TV','tv','What’s on.','Right now.',
    'Browse the kind of live entertainment you enjoy, from current affairs to everyday favorites.'),
  scene('desert','Documentaries','docs','Stay curious.','Go exploring.',
    'Natural worlds, real stories and fresh perspectives. Ask about documentary programming in your region.','desert.webp','desert-mobile-v1.webp'),
  scene('culture','Culture & events','culture','Front-row energy.','At home.',
    'Find music and cultural programming that fits your evening. Lineups vary by region.'),
];

export const deviceGuideFields={
  android:['deviceAndroidNote','Android and Google TV'],
  fire:['deviceFireNote','Amazon Fire TV'],
  smart:['deviceSmartNote','Samsung, LG and other smart TVs'],
  ios:['deviceAppleNote','iPhone, iPad and Apple TV'],
  desktop:['deviceDesktopNote','Windows and macOS'],
};
export const deviceGuideNote=(content,device)=>Object.hasOwn(deviceGuideFields,device)?content?.[deviceGuideFields[device][0]] || '':'';

export const storefrontCopyFields={
  heroLine1:['Headline, first line',34],
  heroLine2:['Headline, second line',34],
  heroIntro:['Hero description',180],
  experienceTitle:['Experience heading',56],
  experienceIntro:['Experience description',220],
  deviceNote:['Public device setup note',240],
  ...Object.fromEntries(Object.values(deviceGuideFields).map(([key,label])=>[key,[label+' setup note',280]])),
};

export function normalizeStorefront(value) {
  if(!value || typeof value!=='object' || Array.isArray(value) ||
    Object.keys(value).some(key=>key!=='openingScene' && !Object.hasOwn(storefrontCopyFields,key))) return null;
  const openingScene=value.openingScene??homeScenes[0].id;
  if(!homeScenes.some(scene=>scene.id===openingScene)) return null;
  const copy={openingScene};
  for(const [key,[,limit]] of Object.entries(storefrontCopyFields)) {
    const text=value[key]??'';
    if(typeof text!=='string' || text.length>limit || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) return null;
    copy[key]=text.trim().replace(/\s+/g,' ');
  }
  return copy;
}
