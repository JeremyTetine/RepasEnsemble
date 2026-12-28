// Semaines types proposées aux nouvelles familles : une liste de plats
// par créneau (index = day_index lundi→dimanche, puis 'lunch'/'dinner').
// Les plats restent du texte libre, comme le reste des menus.

export type WeekTemplate = {
  id: string;
  label: string;
  description: string;
  dishes: Record<string, string>;
};

function buildDishes(lunches: string[], dinners: string[]): Record<string, string> {
  const dishes: Record<string, string> = {};
  lunches.forEach((dish, dayIndex) => {
    dishes[`${dayIndex}-lunch`] = dish;
  });
  dinners.forEach((dish, dayIndex) => {
    dishes[`${dayIndex}-dinner`] = dish;
  });
  return dishes;
}

export const WEEK_TEMPLATES: WeekTemplate[] = [
  {
    id: 'equilibree',
    label: 'Semaine équilibrée',
    description: 'Plats variés, cuisine maison sans se compliquer.',
    dishes: buildDishes(
      [
        'Salade de quinoa aux légumes',
        'Soupe de légumes et pâtes',
        'Wraps de poulet',
        'Salade niçoise',
        'Soupe de pois cassés',
        'Tartines de houmous et crudités',
        'Salade de lentilles',
      ],
      [
        'Poulet rôti et pommes de terre',
        'Pâtes carbonara',
        'Curry de légumes et riz',
        'Poisson pané et haricots verts',
        'Tajine de légumes',
        'Omelette aux fines herbes',
        'Ratatouille et riz',
      ]
    ),
  },
  {
    id: 'rapide',
    label: 'Semaine rapide',
    description: 'Moins de 30 minutes par repas, idées anti-gaspi.',
    dishes: buildDishes(
      [
        'Restes du dîner de la veille',
        'Jambon-beurre et crudités',
        'Salade de pâtes',
        'Œufs brouillés et tartines',
        'Velouté de potimarron',
        'Tartines de thon',
        'Salade composée',
      ],
      [
        'Steak haché aux poêles',
        'Pâtes au saumon',
        'Chili con carne',
        'Frittata aux restes',
        'Couscous express',
        'Pizza maison',
        'Poêlée de saucisse et légumes',
      ]
    ),
  },
];
