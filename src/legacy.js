import { themes } from './shared.js';

// Only translate preset copy. Never send saved drawings or family messages to a translator.
const oldThemes = {
  castle: ['梦幻城堡', '来画一座你心中的梦幻城堡吧！'],
  whale: ['海底探险', '海底有什么？画一个你想遇见的朋友吧！'],
  rocket: ['太空旅行', '坐着火箭出发，你想去哪颗星星？'],
  home: ['森林小屋', '森林里有座小屋，猜猜谁住在里面？'],
};
const oldNames = new Map([
  ['小龙','Dragon'], ['星星','Star'], ['兔子','Bunny'], ['花朵','Flower'], ['彩虹','Rainbow'],
  ['森林小屋','Forest Cabin'], ['彩虹翅膀的鲸鱼','Whale with rainbow wings'], ['粉红色城堡','Pink castle'],
  ['火箭','Rocket'], ['灵感星星（示例）','Sample star'], ['图层','Layer'],
]);

export function englishDefaults(state) {
  if (state.settings.interest === '童话和海洋动物') state.settings.interest = 'fairy tales and sea animals';
  for (const work of state.works) {
    const theme = themes.find(item => item.art === work.art);
    const [title, invitation] = oldThemes[work.art] || [];
    if (work.id === 'first-doodle') {
      if (work.title === '我的第一幅画') work.title = 'My First Drawing';
      if (work.invitation === '森林里的小屋，等你来画新的朋友！') work.invitation = 'Draw a new friend for the cabin in the woods!';
    } else if (theme) {
      if (work.title === title) work.title = theme.title;
      if (work.invitation === invitation) work.invitation = theme.starter;
    }
    if (work.invitation === '来画一画你想到的东西吧！') work.invitation = 'Draw anything you can imagine!';
    for (const event of work.events) {
      if (event.kind === 'invite' && (event.note === invitation || event.note === '来画一画你想到的东西吧！')) {
        event.note = work.invitation;
      }
      if (event.id === 'seed-story' && event.note === '我画了森林里的小屋。下次想给它画一个小花园！') {
        event.note = 'I drew a cabin in the woods. Next time I’ll give it a little garden!';
      }
    }
    for (const layer of work.layers) {
      layer.name = oldNames.get(layer.name) || layer.name.replace(/^画笔图层(?= |$)/, 'Brush layer');
    }
  }
  const titles = new Map(state.works.map(work => [work.id, work.title]));
  for (const notice of state.notices) notice.title = titles.get(notice.workId) || notice.title;
  return state;
}
