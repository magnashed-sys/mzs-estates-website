import {organization, schemaJson, siteOrigin} from '../../lib/public-schema';

export default function OrganizationData({description}: {description: string}) {
  const website = {
    '@type': 'WebSite', '@id': siteOrigin + '/#website', url: siteOrigin,
    name: organization.name, publisher: {'@id': organization['@id']},
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{__html: schemaJson({
    '@graph': [{...organization, description}, website],
  })}} />;
}
