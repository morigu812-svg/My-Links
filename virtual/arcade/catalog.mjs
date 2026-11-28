export const games=[
{id:'shogi',name:'将棋',category:'puzzle',color:'#ad803e55',src:'games/board-games/index.html?game=shogi',description:'木の駒を動かし、持ち駒を使ってCPUの王を詰ませよう。'},
{id:'othello',name:'オセロ',category:'puzzle',color:'#23835b55',src:'games/board-games/index.html?game=othello',description:'黒と白の石を挟んで裏返す。CPUとの読み合いに挑戦。'},
{id:'chess',name:'チェス',category:'puzzle',color:'#8396bf55',src:'games/board-games/index.html?game=chess',description:'キングを守りながら、相手をチェックメイト。'},
{id:'suika',name:'Suika',category:'puzzle',color:'#467f4155',description:'フルーツを落として合体。大きなスイカを目指そう。'},
{id:'garden-gnome',name:'Garden Gnome',category:'action',color:'#8d4dc055',description:'タイミングを合わせてノームを飛ばす、庭の大冒険。'},
{id:'pacman',name:'Pacman',category:'action',color:'#d2ad2455',description:'迷路を駆け抜け、ゴーストをかわしてドットを集めよう。'},
{id:'floppy2048',name:'Floppy 2048',category:'action',color:'#bf6c3155',description:'空を飛ぶ2048。タイミングと数字に挑戦。'},
{id:'floppy-bird',name:'Floppy Bird',category:'action',color:'#3485a355',description:'タップで羽ばたいて、障害物のすき間を進もう。'},
{id:'tetris',name:'Tetris',category:'puzzle',color:'#794dd255',description:'ブロックを回転させて、ラインを消そう。'},
{id:'block-blast',name:'Block Blast',category:'puzzle',color:'#3d8e7655',description:'形を見極めて配置。縦と横の列をそろえよう。'},
{id:'2048',name:'2048',category:'puzzle',color:'#b0813255',description:'同じ数字を重ねて、2048の先へ。'}];
for(const g of games){g.src=g.src||'games/'+g.id+'/index.html';g.thumbnail='assets/thumbnails/'+g.id+'.jpg';g.unit=['shogi','othello','chess'].includes(g.id)?'勝':g.id==='garden-gnome'?'m':'点';g.modes=['shogi','othello','chess'].includes(g.id)?Array.from({length:20},(_,i)=>({id:'level-'+(i+1),name:'CPU レベル '+(i+1)})):g.id==='tetris'?[{id:'normal',name:'テトリス'},{id:'sand',name:'砂テトリス'}]:g.id==='block-blast'?[{id:'classic',name:'クラシック'},{id:'gems',name:'宝石'}]:g.id==='floppy2048'?[{id:'easy',name:'簡単'},{id:'normal',name:'普通'},{id:'hard',name:'難しい'},{id:'extreme',name:'ゲキムズ'}]:[{id:'normal',name:'通常'}];g.defaultMode=['shogi','othello','chess'].includes(g.id)?'level-5':g.modes.find(m=>m.id==='normal')?'normal':g.modes[0].id;}

