const catalog = [
  [/城堡|\bcastles?\b/i, 'castle', 'Pink castle'],
  [/鲸|\bwhales?\b/i, 'whale', 'Whale with rainbow wings'],
  [/龙|\bdragons?\b/i, 'dragon', 'Dragon'],
  [/火箭|\brockets?\b/i, 'rocket', 'Rocket'],
  [/小屋|\b(?:houses?|homes?|cabins?|cottages?)\b/i, 'home', 'Forest Cabin'],
  [/彩虹|\brainbows?\b/i, 'rainbow', 'Rainbow'],
  [/星|\bstars?\b/i, 'star', 'Star'],
  [/兔|\b(?:rabbits?|bunn(?:y|ies))\b/i, 'bunny', 'Bunny'],
  [/花|\bflowers?\b/i, 'flower', 'Flower'],
];

export function components(idea) {
  const subjects = idea.replace(/彩虹(?:色的?)?翅膀|rainbow[ -](?:colored[ -])?wings?\b|rainbow-winged/gi, '');
  const result = catalog.filter(([pattern, key]) => pattern.test(key === 'rainbow' ? subjects : idea));
  return result.length ? result.slice(0, 3).map(([, key, name]) => ({ key, name })) : [{ key: 'star', name: 'Sample star' }];
}
