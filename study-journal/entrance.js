const stage = document.querySelector('.stage');
const study = document.querySelector('#study');
const titleScreen = document.querySelector('#title-screen');
const entrance = document.querySelector('#entrance');
const skip = document.querySelector('#skip');
const desk = study.querySelector('img');
const deskReady = desk.decode().catch(() => {});
entrance.defaultPlaybackRate = 1.3;
entrance.playbackRate = 1.3;
let finishing = false;

async function enterStudy() {
  if (finishing || stage.dataset.scene !== 'entering') return;
  finishing = true;
  entrance.pause();
  await deskReady;
  study.inert = false;
  stage.dataset.scene = 'study';
  skip.hidden = true;
  book.focus({ preventScroll: true });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    study.dataset.reading = '';
  }));
}

function startEntrance() {
  if (stage.dataset.scene !== 'title') {
    enterStudy();
    return;
  }
  stage.dataset.scene = 'entering';
  skip.hidden = false;
  skip.focus({ preventScroll: true });
  if (reducedMotion.matches) {
    enterStudy();
    return;
  }
  entrance.play().catch(enterStudy);
}

titleScreen.addEventListener('click', startEntrance);
skip.addEventListener('click', enterStudy);
entrance.addEventListener('ended', enterStudy);
entrance.addEventListener('error', enterStudy);
stage.addEventListener('keydown', event => {
  if (event.key === 'Escape' && stage.dataset.scene === 'entering') enterStudy();
});
