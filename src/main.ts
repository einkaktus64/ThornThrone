import './index.css';
import { normalizeRoomCode } from './net/protocol';
import { appState, registerScreenRenderer, registerStatsModalOpener, renderScreen } from './ui/state';
import { renderDeckScreen } from './ui/screens/deckScreen';
import { ensureMpSession, renderLobbyScreen } from './ui/screens/lobbyScreen';
import {
  renderMatchScreen,
  resizeArenaCanvas,
  selectMatchCardSlot,
  startBotMatch,
  togglePauseModal,
} from './ui/screens/matchScreen';
import { renderShopScreen } from './ui/screens/shopScreen';
import { openStatsModal } from './ui/screens/statsModal';
import { renderTitleScreen } from './ui/screens/titleScreen';
import { renderTutorialScreen } from './ui/screens/tutorialScreen';

registerScreenRenderer('title', renderTitleScreen);
registerScreenRenderer('deck', renderDeckScreen);
registerScreenRenderer('shop', renderShopScreen);
registerScreenRenderer('lobby', renderLobbyScreen);
registerScreenRenderer('tutorial', renderTutorialScreen);
registerScreenRenderer('match', renderMatchScreen);
registerStatsModalOpener(openStatsModal);

window.addEventListener('resize', () => {
  if (appState.currentScreen === 'match') {
    resizeArenaCanvas();
  }
});

window.addEventListener('keydown', (ev) => {
  if (appState.currentScreen === 'title') {
    if (
      (ev.key === 'Enter' || ev.key === ' ') &&
      document.activeElement?.tagName !== 'INPUT'
    ) {
      ev.preventDefault();
      startBotMatch();
    }
    return;
  }

  if (appState.currentScreen === 'match') {
    if (ev.key === 'Escape' || ev.key.toLowerCase() === 'p') {
      const pauseModal = document.getElementById('pause-modal');
      const isOpen = pauseModal ? !pauseModal.classList.contains('hidden') : false;
      togglePauseModal(!isOpen);
    } else if (ev.key >= '1' && ev.key <= '4') {
      selectMatchCardSlot(Number(ev.key) - 1);
    }
  }
});

const params = new URLSearchParams(window.location.search);
const roomParam = params.get('room');
if (roomParam) {
  appState.joinCodeDraft = normalizeRoomCode(roomParam);
  appState.lobbySubMode = 'join';
  appState.currentScreen = 'lobby';
  renderScreen();
  if (appState.joinCodeDraft.length === 5) {
    ensureMpSession().joinRoom(appState.joinCodeDraft, appState.playerName, appState.activeDeck);
  }
} else if (params.get('autostart') === '1') {
  startBotMatch();
} else {
  renderScreen();
}
