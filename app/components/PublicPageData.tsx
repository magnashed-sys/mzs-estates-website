import {getLocale, getTranslations} from 'next-intl/server';
import {localizedPath} from '../../i18n/public-routing';
import {breadcrumbs, organization, schemaJson, siteOrigin} from '../../lib/public-schema';

const sections = {
  '/real-estate': 'real_estate', '/private-capital': 'private_capital',
  '/consultancy': 'consultancy', '/about': 'about', '/insights': 'insights',
} as const;

export default async function PublicPageData({path}: {path: keyof typeof sections}) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('Header')]);
  const name = path === '/insights' ? 'MZS Insights' : t(sections[path]);
  const localPath = localizedPath(path, locale);
  const trail = breadcrumbs([{name: organization.name, path: localizedPath('/', locale)}, {name, path: localPath}]);
  const url = siteOrigin + localPath;
  const service = ['/consultancy', '/real-estate', '/private-capital'].includes(path);
  const page = {
    '@type': path === '/about' ? 'AboutPage' : path === '/insights' ? 'CollectionPage' : 'WebPage',
    '@id': url + '#webpage', url, name, inLanguage: locale,
    isPartOf: {'@id': siteOrigin + '/#website'}, breadcrumb: {'@id': url + '#breadcrumb'},
    ...(service ? {mainEntity: {'@type': 'Service', name, url, provider: organization}} : {about: organization}),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{__html: schemaJson({
    '@graph': [page, {...trail, '@id': url + '#breadcrumb'}],
  })}} />;
}
