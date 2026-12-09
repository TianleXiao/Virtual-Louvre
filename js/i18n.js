const STORAGE_KEY = 'virtual-louvre-lang';

export const DICT = {
  zh: {
    brand: '卢浮宫虚拟博物馆',
    lobbySubtitle: '沉浸式跨端数字艺术展馆',
    enterExhibition: '进入展厅',
    loadingAssets: '正在加载展厅资源...',
    readyToExplore: '准备就绪，随时开始漫游',
    backToLobby: '大厅',
    switchGrand: '大画廊',
    switchSculpture: '雕塑长廊',
    qualityLabel: '画质',
    qualityAuto: '自适应',
    qualityHigh: '极致',
    qualityMedium: '均衡',
    qualityLow: '流畅',
    fpsMode: '第一人称锁定',
    exitFps: '按 ESC 退出锁定',
    soundOn: '音效开',
    soundOff: '静音',
    materialAuthentic: '写实原材质',
    materialPlaster: '古典石膏',
    catalog: '展品导览',
    prevWork: '上一件',
    nextWork: '下一件',
    autoTour: '自动导览',
    stopTour: '停止导览',
    audioGuide: '语音讲解',
    stopGuide: '停止讲解',
    deepZoom: '高清鉴赏',
    artist: '作者 / 流派',
    date: '创作年代',
    material: '材质媒介',
    location: '原馆藏位置',
    dimensions: '原作尺寸',
    clickToInspect: '点击展品鉴赏 · 点击地面移动',
    hintMove: 'WASD / 方向键',
    hintMoveDesc: '漫游移动',
    hintLook: '拖拽画面 / F 锁定',
    hintLookDesc: '环顾四周',
    hintClick: '点击地面 / 展品',
    hintClickDesc: '平滑传送与鉴赏',
    deepZoomHint: '滚轮 / 双指缩放 · 拖拽平移查看画作笔触细节',
    resetZoom: '重置缩放',
    close: '关闭',
    tierDetected: '已为当前设备自动匹配画质：',
    drsDowngraded: '检测到帧率波动，已自动优化渲染分辨率',
    lodUpgrading: '正在后台加载高清细节模型...',
    lodReady: '高清模型细节已加载完成',
    tourEnded: '本次展厅导览已完成',
    speechUnsupported: '当前浏览器不支持语音合成讲解',
    grandTitle: '红厅 · 大画廊',
    grandSub: '德农馆 — 欧洲文艺复兴与 19 世纪绘画杰作',
    sculptureTitle: '石膏与大理石雕塑长廊',
    sculptureSub: '叙利馆 — 11 尊古希腊罗马与近代雕塑典藏（含完整全集）',
  },
  en: {
    brand: 'Le Louvre Virtuel',
    lobbySubtitle: 'Adaptive Multi-Device Digital Art Experience',
    enterExhibition: 'Enter Exhibition',
    loadingAssets: 'Loading gallery assets...',
    readyToExplore: 'Ready to explore',
    backToLobby: 'Lobby',
    switchGrand: 'Grand Gallery',
    switchSculpture: 'Sculptures',
    qualityLabel: 'Quality',
    qualityAuto: 'Auto',
    qualityHigh: 'High',
    qualityMedium: 'Medium',
    qualityLow: 'Low',
    fpsMode: 'FPS Lock',
    exitFps: 'ESC to unlock',
    soundOn: 'Sound On',
    soundOff: 'Muted',
    materialAuthentic: 'Authentic PBR',
    materialPlaster: 'Classic Plaster',
    catalog: 'Exhibits',
    prevWork: 'Prev',
    nextWork: 'Next',
    autoTour: 'Auto Tour',
    stopTour: 'Stop Tour',
    audioGuide: 'Audio Guide',
    stopGuide: 'Stop Guide',
    deepZoom: 'Deep Zoom',
    artist: 'Artist / School',
    date: 'Date',
    material: 'Medium',
    location: 'Collection',
    dimensions: 'Dimensions',
    clickToInspect: 'Click artwork to inspect · Click floor to walk',
    hintMove: 'WASD / Arrows',
    hintMoveDesc: 'Walk',
    hintLook: 'Drag / F to Lock',
    hintLookDesc: 'Look Around',
    hintClick: 'Click Floor / Art',
    hintClickDesc: 'Glide & Inspect',
    deepZoomHint: 'Scroll or pinch to zoom · Drag to inspect brushwork details',
    resetZoom: 'Reset',
    close: 'Close',
    tierDetected: 'Auto-calibrated for your device: ',
    drsDowngraded: 'Dynamic resolution adjusted for smooth framerate',
    lodUpgrading: 'Streaming high-resolution geometry in background...',
    lodReady: 'High-resolution sculpture details loaded',
    tourEnded: 'Guided tour completed',
    speechUnsupported: 'Speech synthesis is not supported in this browser',
    grandTitle: 'Salle Rouge · Grande Galerie',
    grandSub: 'Denon Wing — Renaissance & 19th-Century European Masterpieces',
    sculptureTitle: 'Galerie des Plâtres',
    sculptureSub: 'Sully Wing — Complete Collection of 11 Classical & Modern Sculptures',
  },
};

export function getLang() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'zh' || saved === 'en') return saved;
  return navigator.language && navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function setLang(lang) {
  localStorage.setItem(STORAGE_KEY, lang);
}

export function t(key, lang = getLang()) {
  return (DICT[lang] && DICT[lang][key]) || DICT.en[key] || key;
}

export function pick(obj, lang = getLang()) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  return obj[lang] || obj.zh || obj.en || '';
}
