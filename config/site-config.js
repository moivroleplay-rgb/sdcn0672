const site = {
  title: 'Bizim Anılarımız',
  subtitle: 'Zaman geçse de bazı anlar hep bizimle kalır...',
  year: '2027',
  hero: {
    eyebrow: '2027 · ÖZEL ALAN',
    titleStart: 'Sen',
    titleAccent: 've',
    titleEnd: 'Ben',
    lead: "2026'nın verdiği en güzel hediye olarak sana yakışır bir hediye ile armağan etmek istiyorum. Siteyi detaylı bir şekilde gez, tam 00.00'da 2026-2027 sekmesini aç yoksa çok şey kaybedersin. Seni seviyorum, iyi ki sen."
  },
  colors: {
    night: '#08091a',
    wine: '#61243e',
    violet: '#3a225d',
    pink: '#ffd1df',
    gold: '#f5d6aa'
  },
  // Yeni sekme eklemek için buraya yeni bir nesne eklemeniz yeterli
  tabs: [
    { id: 'home', label: 'Başlangıç', icon: '✦' },
    { id: 'anilar', label: 'Anılar', icon: '◈' },
    { id: 'notlar', label: 'Notlar', icon: '✎' },
    { id: '2026-2027', label: '2026-2027', icon: '✧' },
    { id: 'kalbimmm', label: 'Kalbimmm', icon: '♥' }
  ],
  // Notlar sekmesindeki kartlar (dilediğiniz gibi düzenleyebilirsiniz)
  notes: [
    {
      tag: '2027',
      title: 'Yeni Başlangıçlar',
      text: 'Bu alan sekme sekme büyüyecek. İstediğimiz zaman yeni bölümler, şarkılar veya planlar ekleyebiliriz.'
    },
    {
      tag: 'PLAN',
      title: 'Birlikte Yapılacaklar',
      text: 'Yeni yerler keşfetmek, daha çok fotoğraf biriktirmek ve her anın tadını çıkarmak.'
    },
    {
      tag: 'YAKINDA',
      title: 'Yeni Sekmeler',
      text: 'Müzik listesi, özel tarihler veya mekan haritası gibi yeni sekmeler buraya kolayca eklenebilir.'
    }
  ],
  fade: 500,
  speed: 1,
  album: { sideways: { 'assets/photos/05.png': [445,786,90], 'assets/photos/11.png': [597,793,-90] } },
  photos: [] // Fotograflari-ekle.cmd ile config/photos.js otomatik doldurulur
};
