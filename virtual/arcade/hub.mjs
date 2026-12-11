import {renderLastGame} from './last-game.mjs?v=gate-defense';

const lastGame = document.getElementById('last-game');
if (lastGame) {
 const admin = !location.pathname.endsWith('visitor.html');
 const refresh = () => renderLastGame(lastGame,admin);
 refresh();
 addEventListener('pageshow',event=>{if(event.persisted)refresh();});
 addEventListener('storage',event=>{if(event.key===null||event.key==='linkBaseLastPlayedGameV1')refresh();});
}
