import type { CategoryDefinition, VisualKind } from './types';

export const MARKETPLACE_CATEGORIES: CategoryDefinition[] = [
  {
    slug: 'smartphones',
    title: 'Smartphones, Tablets & Accessories',
    subtitle: '5G phones, iPads, Android tablets, cases, chargers & power banks',
    subcategories: ['5G Smartphones', 'Tablets', 'GaN Chargers', 'Power Banks', 'Cases & Screen Guards'],
    svgKind: 'smartphone',
    aliases: ['smartphones-tablets', 'mobiles', 'mobile-accessories'],
  },
  {
    slug: 'laptops',
    title: 'Computers, Laptops & Components',
    subtitle: 'MacBooks, ultrabooks, gaming laptops, GPUs, NVMe SSDs & monitors',
    subcategories: ['Ultrabooks', 'Gaming Laptops', 'NVMe SSDs', 'Monitors', 'Keyboards & Mice'],
    svgKind: 'laptop',
    aliases: ['computers', 'computers-laptops', 'accessories', 'storage'],
  },
  {
    slug: 'audio',
    title: 'Audio, Televisions & Appliances',
    subtitle: 'ANC headphones, TWS earbuds, 4K OLED TVs & smart home appliances',
    subcategories: ['ANC Headphones', 'TWS Earbuds', 'OLED & QLED TVs', 'Washing Machines', 'Air Conditioners'],
    svgKind: 'audio',
    aliases: ['televisions', 'home-appliances', 'electronics', 'electronics-appliances'],
  },
  {
    slug: 'fashion',
    title: 'Fashion, Footwear & Accessories',
    subtitle: 'Running shoes, sneakers, apparel, backpacks & travel luggage',
    subcategories: ['Running Shoes', 'Sneakers', 'Apparel', 'Backpacks & Luggage'],
    svgKind: 'fashion',
    aliases: ['fashion-footwear', 'apparel', 'shoes'],
  },
  {
    slug: 'furniture-home',
    title: 'Furniture & Home Decoration',
    subtitle: 'Ergonomic office chairs, study desks, lighting, mattresses & wall decor',
    subcategories: ['Ergonomic Chairs', 'Work Desks', 'Mattresses', 'Ambient Lighting'],
    svgKind: 'furniture',
    aliases: ['furniture', 'home-decor'],
  },
  {
    slug: 'kitchen-household',
    title: 'Kitchen & Household Products',
    subtitle: 'Air fryers, mixer grinders, water purifiers, espresso makers & cookware',
    subcategories: ['Air Fryers', 'Water Purifiers', 'Cookware', 'Mixer Grinders'],
    svgKind: 'kitchen',
    aliases: ['kitchen', 'household'],
  },
  {
    slug: 'beauty-personal-care',
    title: 'Beauty & Personal Care',
    subtitle: 'Skincare serums, sunscreens, hair dryers, trimmers & oral care',
    subcategories: ['Skincare & Serums', 'Grooming & Trimmers', 'Oral Care', 'Hair Styling'],
    svgKind: 'beauty',
    aliases: ['beauty', 'personal-care'],
  },
  {
    slug: 'groceries-food',
    title: 'Groceries, Beverages & Pantry',
    subtitle: 'Specialty coffee, cold-pressed oils, whey protein & dry fruits',
    subcategories: ['Coffee & Tea', 'Dry Fruits & Nuts', 'Protein & Nutrition', 'Cooking Oils'],
    svgKind: 'grocery',
    aliases: ['groceries', 'food', 'gourmet'],
  },
  {
    slug: 'books-stationery',
    title: 'Books, E-Readers & Stationery',
    subtitle: 'Technical books, fiction bestsellers, fountain pens & archival notebooks',
    subcategories: ['Technology & Finance Books', 'Fiction', 'Fountain Pens', 'Notebooks'],
    svgKind: 'book',
    aliases: ['books', 'stationery'],
  },
  {
    slug: 'gaming-entertainment',
    title: 'Gaming & Entertainment',
    subtitle: 'PlayStation 5 consoles, DualSense controllers, handhelds & titles',
    subcategories: ['Consoles', 'Controllers', 'Gaming Headsets', 'Console Games'],
    svgKind: 'gaming',
    aliases: ['gaming', 'video-games'],
  },
  {
    slug: 'sports-fitness',
    title: 'Sports, Fitness & Outdoors',
    subtitle: 'Adjustable dumbbells, yoga mats, bicycles & hydration gear',
    subcategories: ['Strength Training', 'Yoga & Mobility', 'Cycling', 'Badminton & Cricket'],
    svgKind: 'sports',
    aliases: ['sports', 'fitness'],
  },
  {
    slug: 'automotive-accessories',
    title: 'Automotive & Mobility Gear',
    subtitle: '4K dashcams, tyre inflators, ECE helmets & microfiber care kits',
    subcategories: ['Dashcams', 'Tyre Inflators', 'Helmets & Riding Gear', 'Car Care'],
    svgKind: 'automotive',
    aliases: ['automotive', 'car-motorbike'],
  },
  {
    slug: 'toys-baby',
    title: 'Toys, STEM Kits & Baby Care',
    subtitle: 'LEGO Technic sets, educational robotics, strollers & baby monitors',
    subcategories: ['Building Blocks & LEGO', 'STEM Kits', 'Strollers & Gear'],
    svgKind: 'toy',
    aliases: ['toys', 'baby-products'],
  },
  {
    slug: 'jewellery-watches',
    title: 'Jewellery & Watches',
    subtitle: 'Automatic & quartz watches, smartwatches, gold coins & fine silver',
    subcategories: ['Analog & Automatic Watches', 'AMOLED Smartwatches', 'Precious Coins & Jewellery'],
    svgKind: 'watch',
    aliases: ['wearables', 'watches', 'jewellery'],
  },
  {
    slug: 'industrial-office',
    title: 'Industrial, Tools & Office Supplies',
    subtitle: 'Laser printers, digital multimeters, cordless drills & UPS backups',
    subcategories: ['Printers & Scanners', 'Power Tools', 'UPS & Surge Protection', 'Lab Instruments'],
    svgKind: 'office',
    aliases: ['office-supplies', 'industrial', 'tools'],
  },
  {
    slug: 'other-categories',
    title: 'Musical Instruments, Pet & Specialty',
    subtitle: 'MIDI keyboards, studio monitors, pet feeders & newly discovered categories',
    subcategories: ['Musical Instruments', 'Pet Supplies', 'Health Devices'],
    svgKind: 'ssd',
    aliases: ['specialty', 'pet-supplies', 'musical-instruments'],
  },
];

export function normalizeCategorySlug(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean || clean === 'all') return 'all';

  // Preserve exact slug when matching an existing primary product category
  for (const cat of MARKETPLACE_CATEGORIES) {
    if (cat.slug === clean) return cat.slug;
    if (cat.aliases?.includes(clean)) {
      // Keep legacy sub-slugs distinct when products directly use them (televisions, home-appliances, accessories, wearables)
      if (['televisions', 'home-appliances', 'accessories', 'wearables'].includes(clean)) {
        return clean;
      }
      return cat.slug;
    }
  }
  return clean.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'other-categories';
}

export function inferCategoryVisualKind(categorySlug: string): VisualKind {
  const map: Record<string, VisualKind> = {
    smartphones: 'smartphone',
    laptops: 'laptop',
    audio: 'audio',
    televisions: 'tv',
    wearables: 'watch',
    'home-appliances': 'appliance',
    accessories: 'ssd',
    fashion: 'fashion',
    'furniture-home': 'furniture',
    'kitchen-household': 'kitchen',
    'beauty-personal-care': 'beauty',
    'groceries-food': 'grocery',
    'books-stationery': 'book',
    'gaming-entertainment': 'gaming',
    'sports-fitness': 'sports',
    'automotive-accessories': 'automotive',
    'toys-baby': 'toy',
    'jewellery-watches': 'jewellery',
    'industrial-office': 'office',
  };
  return map[categorySlug] ?? 'ssd';
}

export function inferCategoryFromKeywords(text: string): { slug: string; label: string } {
  const lower = text.toLowerCase();
  if (/(iphone|galaxy s|pixel|oneplus \d|smartphone|tablet|ipad)/.test(lower)) {
    return { slug: 'smartphones', label: 'Smartphones, Tablets & Accessories' };
  }
  if (/(macbook|thinkpad|laptop|ssd|nvme|monitor|ryzen|intel)/.test(lower)) {
    return { slug: 'laptops', label: 'Computers, Laptops & Components' };
  }
  if (/(oled|qled|headphone|earbud|speaker|tv|air conditioner|washing machine)/.test(lower)) {
    return { slug: 'audio', label: 'Audio, Televisions & Appliances' };
  }
  if (/(shoe|sneaker|jacket|shirt|jeans|luggage|backpack)/.test(lower)) {
    return { slug: 'fashion', label: 'Fashion, Footwear & Accessories' };
  }
  if (/(chair|desk|sofa|mattress|lamp|table)/.test(lower)) {
    return { slug: 'furniture-home', label: 'Furniture & Home Decoration' };
  }
  if (/(air fryer|purifier|mixer|cookware|kettle|espresso|pan)/.test(lower)) {
    return { slug: 'kitchen-household', label: 'Kitchen & Household Products' };
  }
  if (/(serum|sunscreen|trimmer|shaver|cleanser|moisturizer)/.test(lower)) {
    return { slug: 'beauty-personal-care', label: 'Beauty & Personal Care' };
  }
  if (/(coffee|almond|protein|olive oil|tea|oats|grocery)/.test(lower)) {
    return { slug: 'groceries-food', label: 'Groceries, Beverages & Pantry' };
  }
  if (/(book|paperback|hardcover|kindle|pen|notebook)/.test(lower)) {
    return { slug: 'books-stationery', label: 'Books, E-Readers & Stationery' };
  }
  if (/(playstation|ps5|xbox|nintendo|dualsense|gaming)/.test(lower)) {
    return { slug: 'gaming-entertainment', label: 'Gaming & Entertainment' };
  }
  if (/(dumbbell|yoga|treadmill|bicycle|badminton|cricket)/.test(lower)) {
    return { slug: 'sports-fitness', label: 'Sports, Fitness & Outdoors' };
  }
  if (/(dashcam|inflator|helmet|car |tyre)/.test(lower)) {
    return { slug: 'automotive-accessories', label: 'Automotive & Mobility Gear' };
  }
  if (/(lego|stroller|toy|baby)/.test(lower)) {
    return { slug: 'toys-baby', label: 'Toys, STEM Kits & Baby Care' };
  }
  if (/(watch|casio|seiko|gold|silver|jewellery)/.test(lower)) {
    return { slug: 'jewellery-watches', label: 'Jewellery & Watches' };
  }
  if (/(printer|drill|multimeter|ups|scanner)/.test(lower)) {
    return { slug: 'industrial-office', label: 'Industrial, Tools & Office Supplies' };
  }
  return { slug: 'other-categories', label: 'Musical Instruments, Pet & Specialty' };
}
