export const siteOrigin = 'https://www.mzsgroup.com';
export const organization = {
  '@type': 'Organization',
  '@id': siteOrigin + '/#organization',
  name: 'MZS Group',
  url: siteOrigin,
  logo: siteOrigin + '/images/mzs-group-gold.webp',
};

export function breadcrumbs(items: {name: string; path: string}[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(({name, path}, index) => ({
      '@type': 'ListItem', position: index + 1, name, item: siteOrigin + path,
    })),
  };
}

export function schemaJson(data: object) {
  return JSON.stringify({'@context': 'https://schema.org', ...data}).replace(/</g, '\\u003c');
}
