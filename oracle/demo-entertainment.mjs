// Catalog snapshot of the existing repository's game catalog and BGM manifest.
// Source blobs: d7ed2b79911d3bfc037a94539544924b0aa4dc80, 3b8814c0f71ede1a039bf82cc3b9babb66602109
// No production credentials, media bytes or bypass of the original game access checks.
const games = [
  {
    "id": "shogi",
    "name": "将棋",
    "category": "puzzle",
    "description": "木の駒を動かし、持ち駒を使ってCPUの王を詰ませよう。",
    "path": "virtual/arcade/games/board-games/index.html?game=shogi"
  },
  {
    "id": "othello",
    "name": "オセロ",
    "category": "puzzle",
    "description": "黒と白の石を挟んで裏返す。CPUとの読み合いに挑戦。",
    "path": "virtual/arcade/games/board-games/index.html?game=othello"
  },
  {
    "id": "chess",
    "name": "チェス",
    "category": "puzzle",
    "description": "キングを守りながら、相手をチェックメイト。",
    "path": "virtual/arcade/games/board-games/index.html?game=chess"
  },
  {
    "id": "suika",
    "name": "Suika",
    "category": "puzzle",
    "description": "フルーツを落として合体。大きなスイカを目指そう。",
    "path": "virtual/arcade/games/suika/index.html"
  },
  {
    "id": "garden-gnome",
    "name": "Garden Gnome",
    "category": "action",
    "description": "タイミングを合わせてノームを飛ばす、庭の大冒険。",
    "path": "virtual/arcade/games/garden-gnome/index.html"
  },
  {
    "id": "pacman",
    "name": "Pacman",
    "category": "action",
    "description": "迷路を駆け抜け、ゴーストをかわしてドットを集めよう。",
    "path": "virtual/arcade/games/pacman/index.html"
  },
  {
    "id": "floppy2048",
    "name": "Floppy 2048",
    "category": "action",
    "description": "空を飛ぶ2048。タイミングと数字に挑戦。",
    "path": "virtual/arcade/games/floppy2048/index.html"
  },
  {
    "id": "floppy-bird",
    "name": "Floppy Bird",
    "category": "action",
    "description": "タップで羽ばたいて、障害物のすき間を進もう。",
    "path": "virtual/arcade/games/floppy-bird/index.html"
  },
  {
    "id": "tetris",
    "name": "Tetris",
    "category": "puzzle",
    "description": "ブロックを回転させて、ラインを消そう。",
    "path": "virtual/arcade/games/tetris/index.html"
  },
  {
    "id": "block-blast",
    "name": "Block Blast",
    "category": "puzzle",
    "description": "形を見極めて配置。縦と横の列をそろえよう。",
    "path": "virtual/arcade/games/block-blast/index.html"
  },
  {
    "id": "2048",
    "name": "2048",
    "category": "puzzle",
    "description": "同じ数字を重ねて、2048の先へ。",
    "path": "virtual/arcade/games/2048/index.html"
  },
  {
    "id": "factory",
    "name": "作業ゲー",
    "category": "action",
    "description": "採掘・精製・物流の生産ライン。",
    "path": "virtual/factory/"
  },
  {
    "id": "race",
    "name": "ネオン・レース",
    "category": "action",
    "description": "1周スプリント。",
    "path": "virtual/race/"
  }
];
const tracks = [
  {
    "id": "track-1",
    "title": "曲 1",
    "path": "audio/bgm/track-1.mp3"
  },
  {
    "id": "track-2",
    "title": "曲 2",
    "path": "audio/bgm/track-2.mp3"
  },
  {
    "id": "track-3",
    "title": "曲 3",
    "path": "audio/bgm/track-3.mp3"
  },
  {
    "id": "track-4",
    "title": "曲 4",
    "path": "audio/bgm/track-4.mp3"
  },
  {
    "id": "track-5",
    "title": "曲 5",
    "path": "audio/bgm/track-5.mp3"
  },
  {
    "id": "track-6",
    "title": "曲 6",
    "path": "audio/bgm/track-6.mp3"
  },
  {
    "id": "track-7",
    "title": "曲 7",
    "path": "audio/bgm/track-7.mp3"
  },
  {
    "id": "track-8",
    "title": "曲 8",
    "path": "audio/bgm/track-8.mp3"
  },
  {
    "id": "track-9",
    "title": "曲 9",
    "path": "audio/bgm/track-9.mp3"
  },
  {
    "id": "track-10",
    "title": "曲 10",
    "path": "audio/bgm/track-10.mp3"
  }
];

function origin(value) {
  if (!value) return '';
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.origin !== value) throw Error('Entertainment origin must be exact HTTPS origin');
  return url.origin;
}
export function createDemoEntertainment({gameOrigin='',mediaOrigin=''}={}) {
  const gameBase=origin(gameOrigin),mediaBase=origin(mediaOrigin);
  return Object.freeze({
    snapshot() {
      return {
        games:games.map(({path,...game})=>({...game,local:game.id==='2048',
          launch:gameBase?gameBase+'/'+path:null})),
        tracks:tracks.map(({path,...track})=>({...track,src:mediaBase?mediaBase+'/'+path:null})),
      };
    },
  });
}
