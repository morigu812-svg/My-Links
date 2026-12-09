// Fixed fictional dataset for the combined offline rehearsal. No import from
// the live site, the browser, a spreadsheet, an environment variable or network.
import {createState as quarryState} from '../../virtual/factory/quarry-state.js';
import {createState as factoryState,snapshot as factorySnapshot} from '../../virtual/factory/state.js';
import {WORLD_SAVE_KEYS} from './world-save-archive.mjs';

export function makeRehearsalFixture(){
  const at='2026-12-09T01:00:00.000Z';
  const uuid='00000000-0000-4000-8000-000000000001';
  const link={id:'fixture-link',title:'架空のリンク',url:'https://example.invalid/lesson',category:'検証',
    memo:'架空のメモ\n2行目',favorite:false,createdAt:at,updatedAt:at,visibleToVisitors:false,
    openMode:'internal',isNew:true,excludedFilters:[],thumbnailUrl:''};
  const quarry={...quarryState(null,uuid),position:{x:-9,z:-1.8}};
  const factory=factorySnapshot(factoryState(null,uuid),Date.parse(at));
  const race={tutorialVersion:1,trackVersion:2,recentTimes:[],records:{bestTime:null,bestLap:null,races:0,wins:0},run:null,sound:false};
  const envelope=payload=>JSON.stringify({version:1,savedAt:at,payload});
  return {
    links:[link],
    official:[{id:'fixture-official',name:'架空の公式資料',url:'https://example.invalid/',description:'検証用',
      icon:'📚',kind:'custom',createdAt:at,updatedAt:at}],
    trash:[{...link,id:'fixture-deleted',title:'架空の削除済みリンク',deletedAt:at}],
    memos:[{id:'fixture-memo',title:'架空のメモ',body:'検証用の本文',createdAt:at,updatedAt:at}],
    engagement:{linkIds:[link.id],favorites:[{profile:'visitor-'+'a'.repeat(64),linkId:link.id}],
      views:[{id:link.id,count:5,public:false}]},
    gasRanking:[{board:'2048',id:'0'.repeat(31)+'1',name:'架空の記録',score:128,createdAt:at}],
    worldRanking:{players:[{id:uuid,nickname:'架空の記録'}],scores:[{playerId:uuid,game:'quarry',mode:'normal',score:10,updatedAt:at}]},
    miniSaves:{format:'link-base-mini-games',version:1,createdAt:at,storage:{
      '2048_game_save_v3':JSON.stringify({grid:[[2,0,0,0],[0,4,0,0],[0,0,0,0],[0,0,0,0]],score:0,best:0,won:false,over:false,hasShownWin:false}),
      '2048_game_best_v3':'0',
    },codes:{}},
    worldSaves:{format:'link-base-world-saves',version:1,createdAt:at,storage:
      Object.fromEntries(WORLD_SAVE_KEYS.map((key,i)=>[key,envelope([quarry,factory,race][i])]))},
  };
}
