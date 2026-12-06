import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { AdminEditor, AdminRequestList, AdminRequestReview, AdminWikiList, CorrectionForm, MyRequests, WikiArticle, WikiCategory, WikiHome, WikiNotFound, WikiSearch } from './WikiPrototype';

// Prototype of docs/work/WIKI_DESIGN_20261205, revised per docs/work/WIKI_REVIEW_20261206 (option B). Not implemented in the app. Sample text is unreviewed.
const VIEWPORTS = {
  phone375: { name: '모바일 375px', styles: { width: '375px', height: '812px' }, type: 'mobile' },
  tablet768: { name: '태블릿 768px', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
  laptop1280: { name: '노트북 1280px', styles: { width: '1280px', height: '800px' }, type: 'desktop' },
  desktop1920: { name: 'FHD 1920px', styles: { width: '1920px', height: '1080px' }, type: 'desktop' },
  qhd2560: { name: 'QHD 2560px', styles: { width: '2560px', height: '1440px' }, type: 'desktop' },
};
const at = (value: keyof typeof VIEWPORTS) => ({ globals: { viewport: { value, isRotated: false } } });

const meta = {
  id: 'wiki-prototype',
  title: '위키(프로토타입)/화면',
  parameters: {
    viewport: { options: VIEWPORTS },
    docs: { description: { component: '위키 설계안의 화면 프로토타입입니다. API·DB·로그인 없이 고정 예시 데이터만 씁니다. 본문 예시 문안은 출처 검토 전입니다.' } },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = { name: '위키 메인', render: () => <WikiHome /> };
export const HomeMobile: Story = { name: '위키 메인 · 모바일', render: () => <WikiHome />, ...at('phone375') };

export const Article: Story = { name: '문서 상세 · 노트북 1280(3단 시작)', render: () => <WikiArticle />, ...at('laptop1280') };
export const ArticleFHD: Story = { name: '문서 상세 · FHD(3단)', render: () => <WikiArticle />, ...at('desktop1920') };
export const ArticleQHD: Story = { name: '문서 상세 · QHD', render: () => <WikiArticle />, ...at('qhd2560') };
export const ArticleTablet: Story = { name: '문서 상세 · 태블릿', render: () => <WikiArticle />, ...at('tablet768') };
export const ArticleMobile: Story = { name: '문서 상세 · 모바일(목차 접힘)', render: () => <WikiArticle />, ...at('phone375') };
export const ArticleLoginRequired: Story = { name: '문서 상세 · 비회원 수정 요청(로그인 안내)', render: () => <WikiArticle loginOpen />, ...at('laptop1280') };

export const Category: Story = { name: '분야 목록', render: () => <WikiCategory code="basics" /> };
export const CategoryMobile: Story = { name: '분야 목록 · 모바일', render: () => <WikiCategory code="tasting" />, ...at('phone375') };
export const NotFound: Story = { name: '문서 없음(404·보관)', render: () => <WikiNotFound /> };

export const Search: Story = { name: '검색 결과 (입력해 보기)', render: () => <WikiSearch /> };
export const SearchEmpty: Story = { name: '검색 결과 없음', render: () => <WikiSearch initialQuery="버번 매시빌" /> };
export const SearchMobile: Story = { name: '검색 · 모바일', render: () => <WikiSearch initialQuery="피티드" />, ...at('phone375') };

export const Correction: Story = { name: '수정 요청 작성 (로그인 사용자)', render: () => <CorrectionForm /> };
export const CorrectionMobile: Story = { name: '수정 요청 작성 · 모바일', render: () => <CorrectionForm />, ...at('phone375') };
export const Mine: Story = { name: '내 제보 · 위키 수정 요청 탭', render: () => <MyRequests /> };

export const AdminList: Story = { name: '관리자 · 문서 목록', render: () => <AdminWikiList />, ...at('laptop1280') };
export const AdminNew: Story = { name: '관리자 · 새 문서', render: () => <AdminEditor mode="new" />, ...at('laptop1280') };
export const Editor: Story = { name: '관리자 · 문서 편집', render: () => <AdminEditor />, ...at('laptop1280') };
export const EditorPublish: Story = { name: '관리자 · 공개 확인', render: () => <AdminEditor initialDialog="publish" />, ...at('laptop1280') };
export const EditorArchive: Story = { name: '관리자 · 보관 확인', render: () => <AdminEditor initialDialog="archive" />, ...at('laptop1280') };
export const EditorConflict: Story = { name: '관리자 · 동시 수정 충돌', render: () => <AdminEditor conflict />, ...at('laptop1280') };
export const EditorMobile: Story = { name: '관리자 · 편집 모바일(입력/미리보기 탭)', render: () => <AdminEditor />, ...at('phone375') };

export const RequestList: Story = { name: '관리자 · 수정 요청 목록', render: () => <AdminRequestList />, ...at('laptop1280') };
export const RequestListToApply: Story = { name: '관리자 · 수정 요청 목록(반영 대기)', render: () => <AdminRequestList initialGroup="toApply" />, ...at('laptop1280') };
export const RequestReview: Story = { name: '관리자 · 수정 요청 검토', render: () => <AdminRequestReview />, ...at('laptop1280') };
