import { Container } from "@/components/ui/container";
import { CmsBlockRenderer } from "@/components/storefront/homepage-renderer";
import type { HomepageBlock } from "@/modules/cms/homepage";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

type ContentPageRendererProps = Readonly<{
  title: string;
  blocks: HomepageBlock[];
  locale: StorefrontLocale;
}>;

export function ContentPageRenderer({
  title,
  blocks,
  locale,
}: ContentPageRendererProps) {
  return (
    <Container>
      <main className="cms-page">
        <h1 className="cms-page__title">{title}</h1>
        <div className="homepage-section__blocks">
          {blocks.map((block) => (
            <CmsBlockRenderer
              block={block}
              isPageHeading={false}
              key={block.id}
              locale={locale}
            />
          ))}
        </div>
      </main>
    </Container>
  );
}
