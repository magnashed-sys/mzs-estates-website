import {breadcrumbs, organization, schemaJson, siteOrigin} from '../../../lib/public-schema';
import type {Metadata} from 'next';
import Link from 'next/link';
import Image from 'next/image';
import {notFound} from 'next/navigation';
import {getLocale,getTranslations} from 'next-intl/server';
import {locales,localizedPath} from '../../../i18n/public-routing';
import PublicHeader from '../../components/PublicHeader';
import HomeContactFooter from '../../components/HomeContactFooter';
import IntroCallForm from '../../private-capital/IntroCallForm';
import {getInsight,translations,relatedInsights} from '../../../lib/insights/data';
import {insightPath,INSIGHTS_DISCOVERABLE,safeSource} from '../../../lib/insights/model';
import {insightsCopy} from '../../../lib/insights/copy';
import {florawegCopy} from '../../../lib/insights/floraweg';
import Content from '../Content';
import Cover from '../Cover';
import Share from '../Share';
import {shareLabels} from '../../../lib/insights/share';
import {insightImage} from '../../../lib/insights/images';
import Cards from '../Cards';
import s from '../insights.module.css';
export const dynamic='force-dynamic';
type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const locale=await getLocale(),{slug}=await params,a=await getInsight(locale,slug);
 if(!a) return {title:'MZS Insights',robots:{index:false,follow:false},alternates:{canonical:insightPath(locale)}};
 const variants=await translations(a.article_id),title=a.seo_title||a.title,description=a.seo_description||a.summary,url=insightPath(locale,a.slug);
 const cover=insightImage(a.cover_image),images=cover?[{url:'https://www.mzsgroup.com'+cover.src,width:cover.width,height:cover.height,alt:a.cover_alt}]:undefined;
 return {title,description,alternates:{canonical:url,languages:Object.fromEntries(variants.map(v=>[v.locale,insightPath(v.locale,v.slug)]))},
  robots:{index:INSIGHTS_DISCOVERABLE&&process.env.VERCEL_ENV==='production',follow:INSIGHTS_DISCOVERABLE&&process.env.VERCEL_ENV==='production'},
  openGraph:{type:'article',title,description,url,publishedTime:a.publish_at!,modifiedTime:a.content_updated_on,authors:[a.author],locale,...(images?{images}:{})},
  twitter:{title,description,...(images?{card:'summary_large_image',images}:{})}};
}
export default async function ArticlePage({params}:Props){
 const [locale,t,{slug}]=await Promise.all([getLocale(),getTranslations('Header'),params]);
 const a=await getInsight(locale,slug);if(!a) notFound();
 const isFloraweg=a.cover_image==='/images/insights/floraweg-ondertekening.webp';
 const imageBreak=isFloraweg?(Array.from(a.body.matchAll(/^## /gm))[1]?.index??-1):-1;
 const photoCopy=florawegCopy(locale);
 const [variants,related]=await Promise.all([translations(a.article_id),isFloraweg?Promise.resolve([]):relatedInsights(a)]),c=insightsCopy(locale);
 const labels={'real-estate':t('real_estate'),'private-capital':t('private_capital'),consultancy:t('consultancy')};
 const languageLinks=Object.fromEntries(locales.flatMap(l=>variants.filter(v=>v.locale===l).map(v=>[v.locale,insightPath(v.locale,v.slug)])));
 const path=insightPath(locale,a.slug);
 const trail=breadcrumbs([{name:organization.name,path:localizedPath('/',locale)},{name:'MZS Insights',path:insightPath(locale)},{name:a.title,path}]);
 const schema={'@type':'Article','@id':siteOrigin+path+'#article',headline:a.title,description:a.summary,inLanguage:a.locale,
  datePublished:a.publish_at,dateModified:a.content_updated_on,author:a.author===organization.name?organization:{'@type':'Person',name:a.author},publisher:organization,mainEntityOfPage:'https://www.mzsgroup.com'+insightPath(locale,a.slug),
  ...(insightImage(a.cover_image)?{image:'https://www.mzsgroup.com'+a.cover_image}:{})};
 return <main className={s.page}><div className={s.header}><PublicHeader languageLinks={languageLinks}/></div><div className={s.wrap}>
  <Link className={s.back} href={insightPath(locale)}>← {c.back}</Link>
  <article className={s.article}>
   <header><p className={s.eyebrow}>{labels[a.category]}{a.region&&<> · {a.region}</>}</p><h1>{a.title}</h1><p className={s.lead}>{a.summary}</p>{!isFloraweg&&<p className={s.byline}>{a.author} · {c.updated} <time dateTime={a.content_updated_on}>{new Intl.DateTimeFormat(locale,{dateStyle:'long',timeZone:'UTC'}).format(new Date(a.content_updated_on))}</time></p>}</header>
   <Cover src={a.cover_image} alt={a.cover_alt} priority caption={isFloraweg?photoCopy.caption:undefined}/>
   <div className={s.prose}><Content body={imageBreak>=0?a.body.slice(0,imageBreak):a.body}/></div>
   {isFloraweg&&<figure style={{margin:'36px 0'}}>
    <Image src="/images/case-studies/amsterdam-85-units.webp" alt={photoCopy.renderCaption} width={1400} height={876} sizes="(max-width: 850px) 90vw, 780px" style={{display:'block',width:'100%',height:'auto',borderRadius:5}}/>
    <figcaption style={{fontSize:'.8rem',lineHeight:1.6,color:'#58614f',paddingTop:10}}>{photoCopy.renderCaption}</figcaption>
   </figure>}
   {imageBreak>=0&&<div className={s.prose}><Content body={a.body.slice(imageBreak)}/></div>}
   <Share url={'https://www.mzsgroup.com'+insightPath(locale,a.slug)} title={a.title} labels={shareLabels(locale)}/>
   {!!a.sources.length&&<section className={s.sources}><h2>{c.sources}</h2><ul>{a.sources.filter(u=>safeSource(u)).map(u=><li key={u}><a href={u} rel="noopener noreferrer" target="_blank">{u}</a></li>)}</ul></section>}
   {!isFloraweg&&<div className={s.cta}><Link href={localizedPath('/'+a.category,locale)}>{labels[a.category]} ↗</Link><a href="#introductory-call">{c.contact} ↗</a></div>}
  </article>
  {!isFloraweg&&!!related.length&&<section className={s.related}><h2>{c.related}</h2><Cards items={related} labels={labels}/></section>}
 </div>{!isFloraweg&&<div className={s.contact}><IntroCallForm source={a.category} preview={process.env.VERCEL_ENV==='preview'} sectionNumber="" introduction={c.contact}/></div>}<div className={s.footer}><HomeContactFooter/></div>
 <script type="application/ld+json" dangerouslySetInnerHTML={{__html:schemaJson({'@graph':[schema,trail]})}}/>
 </main>;
}
