// Public game links, not copied game implementations.
// Source: https://github.com/Hibiki2026/Mini-games/tree/7cc09d3a90556444c2a5915d1e3da9d084a03b02
// Keep these separate from the LINK BASE scoring/identity catalog.
const source = 'https://hibiki2026.github.io/Mini-games/';
export const partnerGames = [
  {
    "id": "eight-ball",
    "name": "8 BALL / ビリヤード",
    "category": "sports",
    "description": "8ボールのビリヤード。CPU対戦・2人対戦・練習。"
  },
  {
    "id": "rope-rush",
    "name": "ROPE RUSH / スイングフック",
    "category": "action",
    "description": "ロープをつないで進むスイングアクション。"
  },
  {
    "id": "smart-ball",
    "name": "十球スマートボール",
    "category": "action",
    "description": "十球勝負やタイムアタックに挑戦。"
  },
  {
    "id": "pin-bowling",
    "name": "ピンで決めろ！ボウリング",
    "category": "sports",
    "description": "3Dボウリング。10フレーム対戦と練習。"
  },
  {
    "id": "homerun-sign",
    "name": "3D野球",
    "category": "sports",
    "description": "投球と打撃を操作する3D野球。"
  },
  {
    "id": "tricky-free-kick",
    "name": "裏をかくフリーキック",
    "category": "sports",
    "description": "カーブや低い弾道でゴールを狙う。"
  },
  {
    "id": "block-nuki-volley",
    "name": "ブロック抜きバレー",
    "category": "sports",
    "description": "強打とフェイントでブロックをかわすバレー。"
  },
  {
    "id": "table-tennis",
    "name": "卓球",
    "category": "sports",
    "description": "スワイプで打ち返す3D卓球。"
  },
  {
    "id": "giri-slide",
    "name": "ギリ止めスライド",
    "category": "action",
    "description": "弾いた駒をわっかの中央で止める。"
  },
  {
    "id": "quarry-rush",
    "name": "クォーリー・ラッシュ",
    "category": "action",
    "description": "レース、フリー走行、自作コースに対応。"
  },
  {
    "id": "crane-game",
    "name": "クレーンハブ",
    "category": "action",
    "description": "3種類のクレーンで景品を集める。"
  },
  {
    "id": "collapse-tower",
    "name": "崩壊寸前タワー",
    "category": "action",
    "description": "崩さないようにブロックを積み上げる。"
  },
  {
    "id": "sway-fruit",
    "name": "横揺れフルーツ",
    "category": "puzzle",
    "description": "船の傾きを利用して果物を合体させる。"
  }
].map(game=>({
 ...game,
 partner:true,
 thumbnail:source+'assets/arcade-covers/'+game.id+'.webp',
 href:source+'#'+game.id
}));
export function partnerGameURL(id){
 const game=partnerGames.find(entry=>entry.id===id);
 return game?new URL(game.href):null;
}
