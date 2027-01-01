// App.tsx — Main React SPA component for Who's Nearby
// Covers: initialization, profile setup, grid/map views, filters, payments,
// profile card, games menu, footer navigation.

import { lazy, Suspense, useState, useEffect, useRef, type FormEvent } from 'react';
import type { ProfileCompletionValues } from './modules/profile-completion/ProfileCompletionModule';
import { VipGrantNoticeDialog } from './components/vip-grant-notice-dialog.js';
import type {
  PassPaymentLookup,
  PassPaymentSearchBy,
  PaymentRecord,
  PaymentReviewCopy,
} from './components/PaymentReviewPanel';
import type {
  SpinOddsSlice,
  SpinPrizeKey,
  SpinResult,
  SpinState,
  SpinWheelCopy,
} from './modules/star-menu/StarMenuWheelModule.types.js';
import {
  DEFAULT_HOW_MANY_FILTER,
  matchesHowManyFilter,
  nextHowManyFilterValue,
  normalizeHowManyFilterValue,
} from './utils/how-many-filter';
import {
  createFilterRenewalConfirmationReporter,
  trackEvent,
} from './utils/analytics.js';
import {
  ACCESS_RECHECK_INTERVAL_MS,
  PENDING_ACCESS_RECHECK_STORAGE_KEY,
  canRetryPendingPaymentCheck,
  checkPendingAccessProfile,
  clearPendingAccessRecheck as clearPendingAccessRecheckStorage,
  createPendingAccessRecheck,
  getAccessRecheckRetryDelayMs,
  getMinimumFilterSubscriptionExpiry,
  getMinimumPaidEntitlementExpiry,
  getPaidEntitlementOutcome,
  getActiveAccessState,
  hasUnresolvedPaidPurchase,
  hasFilterOptionAccess,
  getPendingAccessRecheckPhase,
  isPaidEntitlementActive,
  isPendingAccessConfirmed,
  isPaidEntitlementConfirmed,
  loadPendingAccessRecheck,
  selectMostRecentPendingAccessRecheck,
  savePendingAccessRecheck,
  shouldContinueAccessRechecks,
  shouldNotifyFilterAccessEnded,
  shouldNotifyFilterAccessRestored,
  type PendingAccessRecheck,
} from './utils/access-entitlements';
import { filterProfilesByMatchVisibility } from './utils/filter-visibility';
import {
  isLocationSaveConfirmed,
  requestLocationAccess,
} from './utils/request-location.js';
import {
  FILTER_CYCLE_OPTIONS,
  getEffectiveGenderFilterValues,
  isHkmoDateMenOnlyFilterLocked,
  matchesEntryGenderAccess,
  matchesGenderFilter,
  matchesMutualSeekingVisibility,
  matchesOwnPlaystyleTag,
  matchesPlaystyleFilter,
  matchesRoleFilter,
  nextFilterCycleValue,
  normalizeGenderFilterValues,
  type GenderFilterValue,
} from './utils/preference-filters';
import { isInvisibilityExpired, resolveGridVisibility, resolveMapVisibility } from './utils/invisibility-expiry';
import { MAP_ACTIVITY_COPY } from './modules/map/map-activity-copy';
import {
  createFlyingMessageNotice,
  getFlyingMessageNoticeAfterDismissal,
  getFlyingMessageNoticeAfterMessage,
  getFlyingMessageDraftAfterOutcome,
  getFlyingMessagePurchaseResolution,
  shouldAutoDismissFlyingMessageNotice,
  shouldPersistFlyingMessageOutcome,
  type FlyingMessageNoticeState,
} from './utils/purchase-fulfillment.js';
import {
  DEFAULT_FILTER_PREFERENCES,
  loadFilterPreferences,
  removeFilterPreferences,
  saveFilterPreferences,
} from './utils/filter-preferences-storage';
import { hasUploadedMainProfileImage } from './utils/profile-image.js';
import { matchesHeightFilter } from './utils/height-filter.js';
import {
  DEFAULT_PROFILE_STATUS,
  matchesStatusFilter,
  nextStatusFilterValue,
  normalizeProfileStatus,
  profileStatusLabelKey,
} from './utils/profile-status.js';
import { PRIVATE_NOTE_PREFIX, buildPrivateNoteKey, parsePrivateNoteTargetId } from './utils/private-note-key.js';

import { getDefaultDiscoveryView } from './config/app-modules.js';
import {
  resolveAppEntry,
  resolveInitialProfileIdentity,
  type AppBotKey,
  type AppEntryId,
  type AppRuntimeConfig,
} from './config/entries';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import {
  BottomNavigationModule,
  FlyingMessageModule,
  GridFilterModule,
  NearbyGridModule,
  StarMenuWheelModule,
  StatusBarModule,
} from './modules';
import type { StatusBarCopy } from './modules/status-bar/StatusBarModule.tsx';
import {
  countOnlineUsers,
  formatGramBalance,
  readTonapiBalance,
  resolveStatusTier,
} from './utils/status-bar.js';
import {
  buildProfileHeightOptions,
  buildProfileWeightOptions,
  PROFILE_HOW_MANY_CYCLE_OPTIONS,
  PROFILE_PLAYSTYLE_CYCLE_OPTIONS,
  PROFILE_ROLE_CYCLE_OPTIONS,
  PROFILE_SAFETY_CYCLE_OPTIONS,
  PROFILE_WHERE_CYCLE_OPTIONS,
} from './modules/profile-completion/profile-completion-options.js';

const reportFilterRenewalConfirmed = createFilterRenewalConfirmationReporter();

const MapView = lazy(() => import('./modules/map/NearbyMapModule'));
const DailySwipeModule = lazy(() => import('./modules/nearby-grid/DailySwipeModule'));
const PaymentReviewPanel = lazy(() =>
  import('./components/PaymentReviewPanel').then(({ PaymentReviewPanel: Panel }) => ({
    default: Panel,
  })),
);
const ProfileCompletionModule = lazy(() =>
  import('./modules/profile-completion/ProfileCompletionModule'),
);
const WalletConnectModule = lazy(() =>
  import('./modules/wallet/WalletConnectModule'),
);
type GramPayer = import('./modules/wallet/WalletConnectModule').GramPayer;
const HOW_MANY_GROUP_LABELS: Record<string, string> = {
  en: 'Groups Only',
  zh: '仅限群组',
  'zh-CN': '仅限群组',
  zhTW: '僅限群組',
  'zh-TW': '僅限群組',
  ja: 'グループのみ',
  ko: '그룹 전용',
  ru: 'Только группы',
};
const DAILY_SWIPE_COPY: Record<LangKey, Record<string, string>> = {
  en: {
    swipe: 'Swipe',
    dailySwipeComplete: 'You’ve used today’s profile deck. Come back tomorrow.',
    dailySwipeEmpty: 'No visible profiles with uploaded Telegram photos are available right now.',
    dailySwipeStorageError: 'Today’s swipe progress could not be saved. Please retry.',
    dailySwipeSendFailed: 'Interest could not be sent. Your place in the deck has been kept.',
    dailySwipeKnownFailed: 'Could not open the private Known review. This profile remains in the deck.',
    dailySwipePhotoRequired: 'Swipe is only available to users with an uploaded Telegram profile photo.',
    swipeProfile: 'Swipe profile',
    pass: 'Pass',
    interested: 'Interested',
    dailySwipeSending: 'Sending interest…',
    dailySwipeLeftNote: 'Swiped left',
    dailySwipeRightNote: 'Swiped right',
    dailySwipeSkip: 'Skip',
    lastOnline: 'Last online',
    known: 'Known',
    karma: 'Karma',
    knownQuestionTitle: 'Have you met this person?',
    knownQuestionBody: 'Have you met this person? You can’t undo this later.',
    knownYes: 'Yes',
    knownNo: 'No',
    knownRecommendationTitle: 'Would you recommend this person?',
    knownRecommended: 'Recommend',
    knownNotRecommended: 'Not recommend',
    knownLater: 'Later',
    knownProfileAction: 'I haven’t met this person',
    knownAlreadyAsked: 'Already submitted',
    knownProfileFailed: 'Could not save your review. Please try again.',
    knownProfileSent: 'Saved privately. The other person was not notified.',
    knownCheckFailed: 'A required Known question could not be checked. Retry before continuing.',
    knownResponseFailed: 'Your answer could not be saved. Please try again.',
    knownSubmitting: 'Saving your answer…',
  },
  'zh-CN': {
    swipe: '滑动',
    dailySwipeComplete: '今天的资料已浏览完毕，请明天再来。',
    dailySwipeEmpty: '目前没有带有已上传 Telegram 个人照片的可见资料。',
    dailySwipeStorageError: '无法保存今日浏览进度，请重试。',
    dailySwipeSendFailed: '无法发送兴趣信号，当前资料仍会保留。',
    dailySwipeKnownFailed: '无法打开私下的认识评价，此资料仍会保留。',
    dailySwipePhotoRequired: '只有已在 Telegram 上传个人照片的用户才能使用滑动功能。',
    swipeProfile: '滑动资料',
    pass: '跳过',
    interested: '感兴趣',
    dailySwipeSending: '正在发送兴趣信号…',
    dailySwipeLeftNote: '向左滑过',
    dailySwipeRightNote: '向右滑过',
    dailySwipeSkip: '略过',
    lastOnline: '上次在线',
    known: '认识',
    karma: '口碑',
    knownQuestionTitle: '你见过这个人吗？',
    knownQuestionBody: '你见过这个人吗？提交后将无法撤回。',
    knownYes: '见过',
    knownNo: '没见过',
    knownRecommendationTitle: '你愿意推荐这个人吗？',
    knownRecommended: '推荐',
    knownNotRecommended: '不推荐',
    knownLater: '稍后',
    knownProfileAction: '我还没见过这个人',
    knownAlreadyAsked: '已提交',
    knownProfileFailed: '无法保存评价，请重试。',
    knownProfileSent: '已私下保存，对方不会收到通知。',
    knownCheckFailed: '无法检查待回答的问题。请重试后再继续。',
    knownResponseFailed: '无法保存你的回答，请重试。',
    knownSubmitting: '正在保存回答…',
  },
  'zh-TW': {
    swipe: '滑動',
    dailySwipeComplete: '今天的資料已瀏覽完畢，請明天再來。',
    dailySwipeEmpty: '目前沒有可見且已上傳 Telegram 個人照片的資料。',
    dailySwipeStorageError: '無法儲存今日瀏覽進度，請重試。',
    dailySwipeSendFailed: '無法傳送興趣訊號，目前資料仍會保留。',
    dailySwipeKnownFailed: '無法開啟私下的認識評價，目前資料仍會保留。',
    dailySwipePhotoRequired: '只有已在 Telegram 上傳個人照片的用戶才能使用滑動功能。',
    swipeProfile: '滑動資料',
    pass: '略過',
    interested: '感興趣',
    dailySwipeSending: '正在傳送興趣訊號…',
    dailySwipeLeftNote: '向左滑過',
    dailySwipeRightNote: '向右滑過',
    dailySwipeSkip: '略過',
    lastOnline: '上次上線',
    known: '認識',
    karma: '口碑',
    knownQuestionTitle: '你見過這個人嗎？',
    knownQuestionBody: '你見過這個人嗎？提交後將無法撤回。',
    knownYes: '見過',
    knownNo: '沒見過',
    knownRecommendationTitle: '你願意推薦這個人嗎？',
    knownRecommended: '推薦',
    knownNotRecommended: '不推薦',
    knownLater: '稍後',
    knownProfileAction: '我還沒見過這個人',
    knownAlreadyAsked: '已提交',
    knownProfileFailed: '無法儲存評價，請重試。',
    knownProfileSent: '已私下儲存，對方不會收到通知。',
    knownCheckFailed: '無法檢查待回答的問題。請重試後再繼續。',
    knownResponseFailed: '無法儲存你的回答，請重試。',
    knownSubmitting: '正在儲存回答…',
  },
  ja: {
    swipe: 'スワイプ',
    dailySwipeComplete: '今日のプロフィールを見終わりました。明日またご利用ください。',
    dailySwipeEmpty: '現在、Telegramにプロフィール写真をアップロードしている表示可能なプロフィールはありません。',
    dailySwipeStorageError: '今日の閲覧状況を保存できませんでした。もう一度お試しください。',
    dailySwipeSendFailed: '興味を送信できませんでした。このプロフィールはそのまま表示されます。',
    dailySwipeKnownFailed: '非公開の知り合いレビューを開けませんでした。このプロフィールは引き続き表示されます。',
    dailySwipePhotoRequired: 'Telegramにプロフィール写真をアップロードしたユーザーのみスワイプを利用できます。',
    swipeProfile: 'スワイププロフィール',
    pass: 'スキップ',
    interested: '興味あり',
    dailySwipeSending: '興味を送信中…',
    dailySwipeLeftNote: '左にスワイプ',
    dailySwipeRightNote: '右にスワイプ',
    dailySwipeSkip: '保留',
    lastOnline: '最終オンライン',
    known: '知り合い',
    karma: '評価',
    knownQuestionTitle: 'この人に会ったことがありますか？',
    knownQuestionBody: 'この人に会ったことがありますか？回答は取り消せません。',
    knownYes: 'はい',
    knownNo: 'いいえ',
    knownRecommendationTitle: 'この人をおすすめしますか？',
    knownRecommended: 'おすすめする',
    knownNotRecommended: 'おすすめしない',
    knownLater: '後で',
    knownProfileAction: 'この人とはまだ会ったことがありません',
    knownAlreadyAsked: '回答済み',
    knownProfileFailed: '評価を保存できませんでした。もう一度お試しください。',
    knownProfileSent: '非公開で保存しました。相手に通知は送られません。',
    knownCheckFailed: '未回答の質問を確認できませんでした。続行する前に再試行してください。',
    knownResponseFailed: '回答を保存できませんでした。もう一度お試しください。',
    knownSubmitting: '回答を保存しています…',
  },
  ko: {
    swipe: '스와이프',
    dailySwipeComplete: '오늘의 프로필을 모두 확인했습니다. 내일 다시 이용해 주세요.',
    dailySwipeEmpty: '현재 Telegram 프로필 사진을 업로드한 공개 프로필이 없습니다.',
    dailySwipeStorageError: '오늘의 진행 상태를 저장하지 못했습니다. 다시 시도해 주세요.',
    dailySwipeSendFailed: '관심을 보내지 못했습니다. 현재 프로필은 그대로 남아 있습니다.',
    dailySwipeKnownFailed: '비공개 지인 평가를 열 수 없습니다. 이 프로필은 덱에 남습니다.',
    dailySwipePhotoRequired: 'Telegram 프로필 사진을 업로드한 사용자만 스와이프를 사용할 수 있습니다.',
    swipeProfile: '스와이프 프로필',
    pass: '건너뛰기',
    interested: '관심 있음',
    dailySwipeSending: '관심을 보내는 중…',
    dailySwipeLeftNote: '왼쪽으로 넘김',
    dailySwipeRightNote: '오른쪽으로 넘김',
    dailySwipeSkip: '보류',
    lastOnline: '마지막 접속',
    known: '아는 사람',
    karma: '평판',
    knownQuestionTitle: '이 사람을 만난 적이 있나요?',
    knownQuestionBody: '이 사람을 만난 적이 있나요? 답변은 취소할 수 없습니다.',
    knownYes: '예',
    knownNo: '아니요',
    knownRecommendationTitle: '이 사람을 추천하시겠어요?',
    knownRecommended: '추천',
    knownNotRecommended: '추천하지 않음',
    knownLater: '나중에',
    knownProfileAction: '이 사람을 아직 만난 적이 없어요',
    knownAlreadyAsked: '이미 제출함',
    knownProfileFailed: '평가를 저장하지 못했습니다. 다시 시도해 주세요.',
    knownProfileSent: '비공개로 저장했습니다. 상대방에게 알림은 가지 않습니다.',
    knownCheckFailed: '답변이 필요한 질문을 확인하지 못했습니다. 계속하기 전에 다시 시도하세요.',
    knownResponseFailed: '답변을 저장하지 못했습니다. 다시 시도하세요.',
    knownSubmitting: '답변 저장 중…',
  },
  ru: {
    swipe: 'Просмотр',
    dailySwipeComplete: 'Вы просмотрели сегодняшние профили. Возвращайтесь завтра.',
    dailySwipeEmpty: 'Сейчас нет видимых профилей с загруженной фотографией Telegram.',
    dailySwipeStorageError: 'Не удалось сохранить прогресс за сегодня. Попробуйте ещё раз.',
    dailySwipeSendFailed: 'Не удалось отправить сигнал интереса. Профиль останется на месте.',
    dailySwipeKnownFailed: 'Не удалось открыть приватный отзыв о знакомстве. Профиль останется в списке.',
    dailySwipePhotoRequired: 'Просмотр доступен только пользователям, загрузившим фотографию профиля в Telegram.',
    swipeProfile: 'Профиль для просмотра',
    pass: 'Пропустить',
    interested: 'Интересно',
    dailySwipeSending: 'Отправляем сигнал интереса…',
    dailySwipeLeftNote: 'Смахнул влево',
    dailySwipeRightNote: 'Смахнул вправо',
    dailySwipeSkip: 'Отложить',
    lastOnline: 'Последний онлайн',
    known: 'Знакомы',
    karma: 'Репутация',
    knownQuestionTitle: 'Вы встречались с этим человеком?',
    knownQuestionBody: 'Вы встречались с этим человеком? Ответ нельзя будет отменить.',
    knownYes: 'Да',
    knownNo: 'Нет',
    knownRecommendationTitle: 'Вы рекомендуете этого человека?',
    knownRecommended: 'Рекомендую',
    knownNotRecommended: 'Не рекомендую',
    knownLater: 'Позже',
    knownProfileAction: 'Я ещё не встречал этого человека',
    knownAlreadyAsked: 'Уже отправлено',
    knownProfileFailed: 'Не удалось сохранить отзыв. Попробуйте ещё раз.',
    knownProfileSent: 'Сохранено приватно. Другой пользователь не получит уведомление.',
    knownCheckFailed: 'Не удалось проверить ожидающий вопрос. Повторите попытку, прежде чем продолжить.',
    knownResponseFailed: 'Не удалось сохранить ответ. Попробуйте ещё раз.',
    knownSubmitting: 'Сохраняем ответ…',
  },
};
const PROFILE_UPDATE_OFFER_COPY: Record<LangKey, {
  title: string;
  body: string;
  useNow: string;
  forfeit: string;
  failed: string;
  resetAllConfirm: string;
}> = {
  en: {
    title: 'Free profile update',
    body: 'You have received one free opportunity to update your profile. Your existing info is kept and prefilled. Accept to open the edit profile page, or Decline to forfeit this chance.',
    useNow: 'Accept',
    forfeit: 'Decline',
    failed: 'We could not save your choice. Please refresh the app and try again.',
    resetAllConfirm: 'Gift update info to all users? Nothing is cleared — every user keeps all their info and is shown the edit-info screen, prefilled, at their next login for one free update.',
  },
  'zh-CN': {
    title: '免费更新资料',
    body: '您获得了一次免费的资料更新机会。请现在使用或放弃。',
    useNow: '接受',
    forfeit: '拒绝',
    failed: '无法保存您的选择。请刷新应用后重试。',
    resetAllConfirm: '向所有用户赠送资料更新机会？不会清除任何资料——每位用户保留全部信息，下次登录时将显示已预填现有资料的编辑页面，可免费更新一次。',
  },
  'zh-TW': {
    title: '免費更新資料',
    body: '您獲得了一次免費的資料更新機會。請現在使用或放棄。',
    useNow: '接受',
    forfeit: '拒絕',
    failed: '無法儲存您的選擇。請重新整理應用程式後重試。',
    resetAllConfirm: '向所有使用者贈送資料更新機會？不會清除任何資料——每位使用者保留全部資訊，下次登入時將顯示已預填現有資料的編輯頁面，可免費更新一次。',
  },
  ja: {
    title: 'プロフィール無料更新',
    body: 'プロフィールを無料で更新できる機会を1回受け取りました。今すぐ利用するか、放棄してください。',
    useNow: '受け入れる',
    forfeit: '辞退する',
    failed: '選択を保存できませんでした。アプリを更新して、もう一度お試しください。',
    resetAllConfirm: '全ユーザーにプロフィール更新の機会を贈りますか？何も消去されません。全員が既存の情報を保持し、次回ログイン時に現在の内容が入力済みの編集画面が表示され、1回無料で更新できます。',
  },
  ko: {
    title: '무료 프로필 업데이트',
    body: '프로필을 한 번 무료로 업데이트할 수 있습니다. 지금 사용하거나 포기하세요.',
    useNow: '수락',
    forfeit: '거절',
    failed: '선택을 저장하지 못했습니다. 앱을 새로고침한 후 다시 시도해 주세요.',
    resetAllConfirm: '모든 사용자에게 프로필 업데이트 기회를 선물할까요? 아무것도 지워지지 않습니다. 모든 사용자가 기존 정보를 유지하고, 다음 로그인 때 현재 정보가 채워진 편집 화면이 표시되어 한 번 무료로 업데이트할 수 있습니다.',
  },
  ru: {
    title: 'Бесплатное обновление профиля',
    body: 'Вам доступно одно бесплатное обновление профиля. Используйте его сейчас или откажитесь.',
    useNow: 'Принять',
    forfeit: 'Отклонить',
    failed: 'Не удалось сохранить выбор. Обновите приложение и попробуйте снова.',
    resetAllConfirm: 'Подарить всем пользователям обновление профиля? Ничего не удаляется — все сохраняют свои данные, а при следующем входе откроется экран редактирования с уже заполненными данными для одного бесплатного обновления.',
  },
};
const FILTER_UI_COPY: Record<LangKey, {
  hideNonMatching: string;
  accessRequired: string;
  renewAccess: string;
  renewFromNotice: string;
  renewEarly: string;
  renewalPending: string;
  filterSubscriptionExpires: string;
  renewingAccess: string;
  accessEnded: string;
  accessRestored: string;
  hkmoMenOnly: string;
}> = {
  en: { hideNonMatching: 'Hide non-matching users', accessRequired: 'VIP or an active filter subscription is required to use filters.', renewAccess: 'Get filter access', renewFromNotice: 'Renew filter access', renewEarly: 'Extend filter access', renewalPending: 'Confirming renewal…', filterSubscriptionExpires: 'Filter subscription expires:', renewingAccess: 'Opening payment…', accessEnded: 'Your VIP or filter access ended. Saved filter settings were cleared and defaults restored.', accessRestored: 'Your VIP or filter access is active again. Premium filters are available.', hkmoMenOnly: 'HKMO Date search is locked to men for non-VIP users.' },
  'zh-CN': { hideNonMatching: '隐藏不匹配的用户', accessRequired: '使用筛选需要 VIP 或有效筛选订阅。', renewAccess: '获取筛选权限', renewFromNotice: '续订筛选权限', renewEarly: '提前延长筛选权限', renewalPending: '正在确认续订…', filterSubscriptionExpires: '筛选订阅到期时间：', renewingAccess: '正在打开付款…', accessEnded: '您的 VIP 或筛选权限已结束。已清除保存的筛选设置并恢复默认值。', accessRestored: '您的 VIP 或筛选权限已恢复，现在可以使用高级筛选。', hkmoMenOnly: 'HKMO Date 非 VIP 用户仅可筛选男性。' },
  'zh-TW': { hideNonMatching: '隱藏不符合條件的用戶', accessRequired: '使用篩選需要 VIP 或有效篩選訂閱。', renewAccess: '取得篩選權限', renewFromNotice: '續訂篩選權限', renewEarly: '提前延長篩選權限', renewalPending: '正在確認續訂…', filterSubscriptionExpires: '篩選訂閱到期時間：', renewingAccess: '正在開啟付款…', accessEnded: '您的 VIP 或篩選權限已結束。已清除已儲存的篩選設定並恢復預設值。', accessRestored: '您的 VIP 或篩選權限已恢復，現在可以使用進階篩選。', hkmoMenOnly: 'HKMO Date 非 VIP 用戶僅可篩選男性。' },
  ja: { hideNonMatching: '条件に合わないユーザーを非表示', accessRequired: 'フィルターを使うにはVIPまたは有効な購読が必要です。', renewAccess: 'フィルターを利用する', renewFromNotice: 'フィルター利用を更新', renewEarly: 'フィルター利用期間を延長', renewalPending: '更新を確認中…', filterSubscriptionExpires: 'フィルター利用期限:', renewingAccess: '決済を開いています…', accessEnded: 'VIPまたはフィルター利用権が終了しました。保存済みの設定を削除し、初期設定に戻しました。', accessRestored: 'VIPまたはフィルター利用権が復元されました。プレミアムフィルターを利用できます。', hkmoMenOnly: 'HKMO DateではVIP以外のユーザーは男性のみ検索できます。' },
  ko: { hideNonMatching: '조건에 맞지 않는 사용자 숨기기', accessRequired: '필터를 사용하려면 VIP 또는 활성 필터 구독이 필요합니다.', renewAccess: '필터 이용권 받기', renewFromNotice: '필터 이용권 갱신', renewEarly: '필터 이용 기간 연장', renewalPending: '갱신 확인 중…', filterSubscriptionExpires: '필터 구독 만료:', renewingAccess: '결제 창을 여는 중…', accessEnded: 'VIP 또는 필터 이용 권한이 종료되었습니다. 저장된 필터 설정을 지우고 기본값으로 복원했습니다.', accessRestored: 'VIP 또는 필터 이용 권한이 복원되었습니다. 프리미엄 필터를 사용할 수 있습니다.', hkmoMenOnly: 'HKMO Date에서는 VIP가 아닌 사용자는 남성만 검색할 수 있습니다.' },
  ru: { hideNonMatching: 'Скрывать неподходящих пользователей', accessRequired: 'Для фильтров нужен VIP или активная подписка.', renewAccess: 'Получить доступ к фильтрам', renewFromNotice: 'Продлить доступ к фильтрам', renewEarly: 'Продлить доступ заранее', renewalPending: 'Подтверждаем продление…', filterSubscriptionExpires: 'Подписка действует до:', renewingAccess: 'Открываем оплату…', accessEnded: 'Доступ VIP или к фильтрам завершён. Сохранённые настройки фильтров удалены, восстановлены значения по умолчанию.', accessRestored: 'Доступ VIP или к фильтрам восстановлен. Премиум-фильтры снова доступны.', hkmoMenOnly: 'В HKMO Date пользователи без VIP могут искать только мужчин.' },
};
const PAYMENT_RECHECK_COPY: Record<LangKey, {
  checking: string;
  pending: string;
  checkAgain: string;
  checkingButton: string;
}> = {
  en: { checking: 'Checking your {entitlement} purchase…', pending: 'Your {entitlement} purchase is not confirmed yet.', checkAgain: 'Check again', checkingButton: 'Checking…' },
  'zh-CN': { checking: '正在确认您的{entitlement}订单…', pending: '您的{entitlement}订单尚未确认。', checkAgain: '重新检查', checkingButton: '正在检查…' },
  'zh-TW': { checking: '正在確認您的{entitlement}訂單…', pending: '您的{entitlement}訂單尚未確認。', checkAgain: '重新檢查', checkingButton: '正在檢查…' },
  ja: { checking: '購入した{entitlement}を確認しています…', pending: '購入した{entitlement}はまだ確認されていません。', checkAgain: 'もう一度確認', checkingButton: '確認中…' },
  ko: { checking: '구매한 {entitlement}을 확인하고 있습니다…', pending: '구매한 {entitlement}이 아직 확인되지 않았습니다.', checkAgain: '다시 확인', checkingButton: '확인 중…' },
  ru: { checking: 'Проверяем покупку: {entitlement}…', pending: 'Покупка «{entitlement}» ещё не подтверждена.', checkAgain: 'Проверить снова', checkingButton: 'Проверяем…' },
};
const PAYMENT_RECHECK_ENTITLEMENT_COPY: Record<
  LangKey,
  Record<PendingAccessRecheck['entitlement'], string>
> = {
  en: {
    filter: 'filter subscription',
    vip: 'VIP access',
    invisible: 'invisibility pass',
    hideAge: 'Hide Age pass',
    editProfile: 'profile editing pass',
  },
  'zh-CN': {
    filter: '筛选订阅',
    vip: 'VIP 权限',
    invisible: '隐身权限',
    hideAge: '隐藏年龄权限',
    editProfile: '资料编辑权限',
  },
  'zh-TW': {
    filter: '篩選訂閱',
    vip: 'VIP 權限',
    invisible: '隱身權限',
    hideAge: '隱藏年齡權限',
    editProfile: '資料編輯權限',
  },
  ja: {
    filter: 'フィルター利用権',
    vip: 'VIP利用権',
    invisible: '非表示パス',
    hideAge: '年齢非表示パス',
    editProfile: 'プロフィール編集パス',
  },
  ko: {
    filter: '필터 이용권',
    vip: 'VIP 이용권',
    invisible: '비공개 이용권',
    hideAge: '나이 숨김 이용권',
    editProfile: '프로필 편집 이용권',
  },
  ru: {
    filter: 'подписка на фильтры',
    vip: 'доступ VIP',
    invisible: 'режим невидимости',
    hideAge: 'скрытие возраста',
    editProfile: 'редактирование профиля',
  },
};
const FILTER_EARLY_RENEWAL_PROMPT_COPY: Record<LangKey, string> = {
  en: 'Extend your filter subscription by 30 days from its current expiry for 1,000 Telegram Stars?',
  'zh-CN': '支付 1,000 Telegram Stars，将筛选订阅从当前到期时间起延长 30 天？',
  'zh-TW': '支付 1,000 Telegram Stars，將篩選訂閱從目前到期時間起延長 30 天？',
  ja: 'Telegram Stars 1,000個で、現在の期限からフィルター利用期間を30日延長しますか？',
  ko: 'Telegram Stars 1,000개로 현재 만료일부터 필터 이용 기간을 30일 연장할까요?',
  ru: 'Продлить подписку на фильтры на 30 дней после текущего срока за 1 000 Telegram Stars?',
};
const PAID_FEATURE_NOTICE_COPY: Record<LangKey, {
  hideAgeEnded: string;
  hideAgeActive: string;
  hideAgeActiveNoExpiry: string;
  renewHideAge: string;
  invisibleEnded: string;
  invisibleActive: string;
  invisibleActiveNoExpiry: string;
  renewInvisible: string;
  renewing: string;
}> = {
  en: {
    hideAgeEnded: 'Age hiding ended. Renew it to hide your age again.',
    hideAgeActive: 'Your age is hidden until {date}.',
    hideAgeActiveNoExpiry: 'Your age is hidden.',
    renewHideAge: 'Renew age hiding',
    invisibleEnded: 'Your invisibility period ended. Renew it to hide your profile again.',
    invisibleActive: 'Your profile is hidden until {date}.',
    invisibleActiveNoExpiry: 'Your profile is hidden from the grid.',
    renewInvisible: 'Renew invisibility',
    renewing: 'Opening payment…',
  },
  'zh-CN': {
    hideAgeEnded: '隐藏年龄的权限已结束。续订后可再次隐藏年龄。',
    hideAgeActive: '您的年龄已隐藏至 {date}。',
    hideAgeActiveNoExpiry: '您的年龄已隐藏。',
    renewHideAge: '续订隐藏年龄',
    invisibleEnded: '隐身期限已结束。续订后可再次隐藏个人资料。',
    invisibleActive: '您的个人资料已隐藏至 {date}。',
    invisibleActiveNoExpiry: '您的个人资料已从网格中隐藏。',
    renewInvisible: '续订隐身',
    renewing: '正在打开付款…',
  },
  'zh-TW': {
    hideAgeEnded: '隱藏年齡的權限已結束。續訂後可再次隱藏年齡。',
    hideAgeActive: '您的年齡已隱藏至 {date}。',
    hideAgeActiveNoExpiry: '您的年齡已隱藏。',
    renewHideAge: '續訂隱藏年齡',
    invisibleEnded: '隱身期限已結束。續訂後可再次隱藏個人資料。',
    invisibleActive: '您的個人資料已隱藏至 {date}。',
    invisibleActiveNoExpiry: '您的個人資料已從網格中隱藏。',
    renewInvisible: '續訂隱身',
    renewing: '正在開啟付款…',
  },
  ja: {
    hideAgeEnded: '年齢非表示の利用期間が終了しました。更新すると再び年齢を隠せます。',
    hideAgeActive: '年齢は {date} まで非表示です。',
    hideAgeActiveNoExpiry: '年齢は非表示です。',
    renewHideAge: '年齢非表示を更新',
    invisibleEnded: '非表示期間が終了しました。更新するとプロフィールを再び隠せます。',
    invisibleActive: 'プロフィールは {date} まで非表示です。',
    invisibleActiveNoExpiry: 'プロフィールはグリッドに表示されていません。',
    renewInvisible: '非表示を更新',
    renewing: '決済を開いています…',
  },
  ko: {
    hideAgeEnded: '나이 숨김 이용 기간이 끝났습니다. 갱신하면 나이를 다시 숨길 수 있습니다.',
    hideAgeActive: '나이가 {date}까지 숨겨져 있습니다.',
    hideAgeActiveNoExpiry: '나이가 숨겨져 있습니다.',
    renewHideAge: '나이 숨김 갱신',
    invisibleEnded: '비공개 이용 기간이 끝났습니다. 갱신하면 프로필을 다시 숨길 수 있습니다.',
    invisibleActive: '프로필이 {date}까지 숨겨져 있습니다.',
    invisibleActiveNoExpiry: '프로필이 그리드에서 숨겨져 있습니다.',
    renewInvisible: '비공개 갱신',
    renewing: '결제 창을 여는 중…',
  },
  ru: {
    hideAgeEnded: 'Срок скрытия возраста закончился. Продлите доступ, чтобы снова скрыть возраст.',
    hideAgeActive: 'Возраст скрыт до {date}.',
    hideAgeActiveNoExpiry: 'Возраст скрыт.',
    renewHideAge: 'Продлить скрытие возраста',
    invisibleEnded: 'Срок невидимости закончился. Продлите доступ, чтобы снова скрыть профиль.',
    invisibleActive: 'Профиль скрыт до {date}.',
    invisibleActiveNoExpiry: 'Профиль скрыт из сетки.',
    renewInvisible: 'Продлить невидимость',
    renewing: 'Открываем оплату…',
  },
};
// Admin Menu → App settings. Three destinations an admin can change without a
// redeploy: the community channel link shown in notices, the chat the bottom-nav
// chat button opens, and the channel grant announcements are posted to.
type AppSettingsCopy = {
  heading: string;
  channelUrl: string;
  chatUrl: string;
  notifyChannel: string;
  channelUrlHint: string;
  chatUrlHint: string;
  notifyChannelHint: string;
  save: string;
  saving: string;
  saved: string;
  failed: string;
};

const APP_SETTINGS_COPY: Record<LangKey, AppSettingsCopy> = {
  en: {
    heading: 'App settings',
    channelUrl: 'Channel link',
    chatUrl: 'Chat button target',
    notifyChannel: 'Notify channel',
    channelUrlHint: 'https://t.me/yourchannel',
    chatUrlHint: 'Chat the bottom-nav button opens',
    notifyChannelHint: '@yourchannel — announcements are posted and pinned here',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Setting saved.',
    failed: 'Could not save the setting.',
  },
  'zh-CN': {
    heading: '应用设置',
    channelUrl: '频道链接',
    chatUrl: '聊天按钮目标',
    notifyChannel: '通知频道',
    channelUrlHint: 'https://t.me/你的频道',
    chatUrlHint: '底部导航聊天按钮打开的聊天',
    notifyChannelHint: '@你的频道 — 公告将在此发布并置顶',
    save: '保存',
    saving: '保存中…',
    saved: '设置已保存。',
    failed: '无法保存设置。',
  },
  'zh-TW': {
    heading: '應用程式設定',
    channelUrl: '頻道連結',
    chatUrl: '聊天按鈕目標',
    notifyChannel: '通知頻道',
    channelUrlHint: 'https://t.me/你的頻道',
    chatUrlHint: '底部導覽聊天按鈕開啟的聊天',
    notifyChannelHint: '@你的頻道 — 公告將在此發布並置頂',
    save: '儲存',
    saving: '儲存中…',
    saved: '設定已儲存。',
    failed: '無法儲存設定。',
  },
  ja: {
    heading: 'アプリ設定',
    channelUrl: 'チャンネルリンク',
    chatUrl: 'チャットボタンの遷移先',
    notifyChannel: '通知チャンネル',
    channelUrlHint: 'https://t.me/yourchannel',
    chatUrlHint: '下部ナビのチャットボタンが開くチャット',
    notifyChannelHint: '@yourchannel — お知らせはここに投稿され固定されます',
    save: '保存',
    saving: '保存中…',
    saved: '設定を保存しました。',
    failed: '設定を保存できませんでした。',
  },
  ko: {
    heading: '앱 설정',
    channelUrl: '채널 링크',
    chatUrl: '채팅 버튼 대상',
    notifyChannel: '알림 채널',
    channelUrlHint: 'https://t.me/yourchannel',
    chatUrlHint: '하단 내비게이션 채팅 버튼이 여는 채팅',
    notifyChannelHint: '@yourchannel — 공지가 게시되고 고정됩니다',
    save: '저장',
    saving: '저장 중…',
    saved: '설정이 저장되었습니다.',
    failed: '설정을 저장하지 못했습니다.',
  },
  ru: {
    heading: 'Настройки приложения',
    channelUrl: 'Ссылка на канал',
    chatUrl: 'Куда ведёт кнопка чата',
    notifyChannel: 'Канал уведомлений',
    channelUrlHint: 'https://t.me/yourchannel',
    chatUrlHint: 'Чат, который открывает кнопка в нижней навигации',
    notifyChannelHint: '@yourchannel — сюда публикуются и закрепляются анонсы',
    save: 'Сохранить',
    saving: 'Сохранение…',
    saved: 'Настройка сохранена.',
    failed: 'Не удалось сохранить настройку.',
  },
};

// `roleOff` is the Slut value itself; `roleOffOff` is what the single role
// button says when no role filter is applied. They were two buttons before.
const FILTER_CYCLE_COPY: Record<
  LangKey,
  { roleOff: string; roleOffOff: string; depends: string; partyWithStuff: string }
> = {
  en: { roleOff: 'Slut', roleOffOff: 'Slut(off)', depends: 'Depends', partyWithStuff: 'Party with stuff' },
  'zh-CN': { roleOff: 'Slut', roleOffOff: 'Slut(关)', depends: '视情况而定', partyWithStuff: '带东西的派对' },
  'zh-TW': { roleOff: 'Slut', roleOffOff: 'Slut(關)', depends: '視情況而定', partyWithStuff: '帶東西的派對' },
  ja: { roleOff: 'Slut', roleOffOff: 'Slut(オフ)', depends: '場合による', partyWithStuff: '薬物ありのパーティー' },
  ko: { roleOff: 'Slut', roleOffOff: 'Slut(끔)', depends: '상황에 따라', partyWithStuff: '약물이 있는 파티' },
  ru: { roleOff: 'Slut', roleOffOff: 'Slut(выкл)', depends: 'Зависит от ситуации', partyWithStuff: 'Вечеринка с веществами' },
};

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        initDataUnsafe?: {
          user?: {
            id: number;
            first_name: string;
            last_name?: string;
            username?: string;
            photo_url?: string;
            language_code?: string;
          };
          start_param?: string;
        };
        ready?: () => void;
        expand?: () => void;
        openTelegramLink?: (url: string) => void;
        openLink?: (url: string) => void;
        showAlert?: (message: string) => void;
        openInvoice?: (url: string, callback?: (status: string) => void) => void;
        CloudStorage?: {
          setItem?: (key: string, value: string, callback?: (error?: string) => void) => void;
          getItem?: (key: string, callback?: (error?: string, value?: string) => void) => void;
        };
      };
    };
  }
}

const PAYMENT_WORKER_URL = 'https://whosnearbybot.mileschan852.workers.dev';

// Copy for the optional Gram (TON) payment rail, offered only once a wallet is
// connected. Stars remain the default and are always shown first.
type GramCopy = {
  payWithGram: string;
  gramWalletRequired: string;
  gramQuoteFailed: string;
  gramConfirm: string;
  gramPending: string;
  gramPaid: string;
};

const GRAM_COPY: Record<LangKey, GramCopy> = {
  en: {
    payWithGram: 'Pay {gram} Gram instead',
    gramWalletRequired: 'Connect your wallet first to pay in Gram.',
    gramQuoteFailed: 'The Gram price could not be loaded. Try again.',
    gramConfirm: 'Pay {gram} Gram (≈ ${usd}) for this? The amount is taken at the live TON rate.',
    gramPending: 'Payment sent. It is still confirming on chain; access unlocks automatically once it lands.',
    gramPaid: 'Paid in Gram.',
  },
  'zh-CN': {
    payWithGram: '改用 {gram} Gram 支付',
    gramWalletRequired: '请先连接钱包才能使用 Gram 支付。',
    gramQuoteFailed: '无法获取 Gram 价格，请重试。',
    gramConfirm: '确认以 {gram} Gram（约 ${usd}）支付？金额按实时 TON 汇率计算。',
    gramPending: '已发送付款，正在等待链上确认，到账后会自动开通。',
    gramPaid: '已用 Gram 支付。',
  },
  'zh-TW': {
    payWithGram: '改用 {gram} Gram 支付',
    gramWalletRequired: '請先連接錢包才能使用 Gram 支付。',
    gramQuoteFailed: '無法取得 Gram 價格，請重試。',
    gramConfirm: '確認以 {gram} Gram（約 ${usd}）支付？金額按即時 TON 匯率計算。',
    gramPending: '已發送付款，正在等待鏈上確認，到帳後會自動開通。',
    gramPaid: '已用 Gram 支付。',
  },
  ja: {
    payWithGram: '{gram} Gram で支払う',
    gramWalletRequired: 'Gram で支払うには先にウォレットを接続してください。',
    gramQuoteFailed: 'Gram の価格を取得できませんでした。もう一度お試しください。',
    gramConfirm: '{gram} Gram（約 ${usd}）で支払いますか？金額は最新の TON レートで計算されます。',
    gramPending: '送金しました。チェーンでの確認待ちです。完了すると自動的に有効になります。',
    gramPaid: 'Gram で支払いました。',
  },
  ko: {
    payWithGram: '{gram} Gram으로 결제',
    gramWalletRequired: 'Gram 결제를 사용하려면 먼저 지갑을 연결하세요.',
    gramQuoteFailed: 'Gram 가격을 불러오지 못했습니다. 다시 시도하세요.',
    gramConfirm: '{gram} Gram(약 ${usd})으로 결제할까요? 금액은 실시간 TON 환율로 계산됩니다.',
    gramPending: '송금했습니다. 체인 확인 중이며, 완료되면 자동으로 활성화됩니다.',
    gramPaid: 'Gram으로 결제했습니다.',
  },
  ru: {
    payWithGram: 'Оплатить {gram} Gram',
    gramWalletRequired: 'Сначала подключите кошелёк, чтобы платить в Gram.',
    gramQuoteFailed: 'Не удалось получить цену в Gram. Попробуйте снова.',
    gramConfirm: 'Оплатить {gram} Gram (≈ ${usd})? Сумма считается по текущему курсу TON.',
    gramPending: 'Платёж отправлен и подтверждается в сети. Доступ включится автоматически.',
    gramPaid: 'Оплачено в Gram.',
  },
};
const NEARBY_REFRESH_INTERVAL_MS = 15 * 60_000;
const WORKER_REQUEST_TIMEOUT_MS = 12_000;

type LangKey = 'en' | 'zh-CN' | 'zh-TW' | 'ja' | 'ko' | 'ru';

// The language the user picked with the header button outranks the Telegram
// locale on every later start, so a manual choice survives a reload.
const LANG_STORAGE_KEY = 'whos_nearby_lang';
const SUPPORTED_LANGS: readonly LangKey[] = ['en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'ru'];

function readStoredLang(): LangKey | null {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    return SUPPORTED_LANGS.includes(raw as LangKey) ? (raw as LangKey) : null;
  } catch {
    return null;
  }
}

function storeLang(value: LangKey) {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, value);
  } catch {
    /* a blocked storage must never break the language switch */
  }
}

function resolveTelegramLang(code: string): LangKey {
  const value = code.toLowerCase();
  if (value.startsWith('zh')) {
    return value.includes('tw') || value.includes('hk') || value.includes('hant')
      ? 'zh-TW'
      : 'zh-CN';
  }
  if (value.startsWith('ja')) return 'ja';
  if (value.startsWith('ko')) return 'ko';
  if (value.startsWith('ru')) return 'ru';
  return 'en';
}

const LANG_MENU_LABELS: Record<LangKey, { name: string; aria: string }> = {
  en: { name: 'English', aria: 'Language' },
  'zh-CN': { name: '简体中文', aria: '语言' },
  'zh-TW': { name: '繁體中文', aria: '語言' },
  ja: { name: '日本語', aria: '言語' },
  ko: { name: '한국어', aria: '언어' },
  ru: { name: 'Русский', aria: 'Язык' },
};

// The status bar under the header. "Stars" is what the caller has actually paid
// in Telegram Stars inside this app, because Telegram never hands a Mini App
// the user's personal Stars balance; the bar's own tooltip says so.
const STATUS_BAR_COPY: Record<LangKey, StatusBarCopy> = {
  en: {
    tickets: 'Tickets',
    online: 'Online',
    gram: 'Gram',
    noWallet: '—',
    tierVip: 'VIP',
    tierUnlocked: 'Unlocked',
    tierFree: 'Free',
  },
  'zh-CN': {
    tickets: '次数',
    online: '在线',
    gram: 'Gram',
    noWallet: '—',
    tierVip: 'VIP',
    tierUnlocked: '已解锁',
    tierFree: '免费',
  },
  'zh-TW': {
    tickets: '次數',
    online: '在線',
    gram: 'Gram',
    noWallet: '—',
    tierVip: 'VIP',
    tierUnlocked: '已解鎖',
    tierFree: '免費',
  },
  ja: {
    tickets: '回数',
    online: 'オンライン',
    gram: 'Gram',
    noWallet: '—',
    tierVip: 'VIP',
    tierUnlocked: '解除済み',
    tierFree: '無料',
  },
  ko: {
    tickets: '횟수',
    online: '온라인',
    gram: 'Gram',
    noWallet: '—',
    tierVip: 'VIP',
    tierUnlocked: '해제됨',
    tierFree: '무료',
  },
  ru: {
    tickets: 'Прокруты',
    online: 'Онлайн',
    gram: 'Gram',
    noWallet: '—',
    tierVip: 'VIP',
    tierUnlocked: 'Открыто',
    tierFree: 'Бесплатно',
  },
};
type GiftSpinCopy = {
  title: string;
  amount: string;
  amountHint: string;
  recipients: string;
  recipientsHint: string;
  confirm: string;
  cancel: string;
  working: string;
  invalid: string;
};

// One row: how many tickets each user gets, and how many users. 0 recipients
// means everyone. There is no expiry choice any more, because tickets never
// expire, and no login-window choice: eligibility is "the account existed
// before the giveaway", enforced server-side.
const GIFT_SPIN_COPY: Record<LangKey, GiftSpinCopy> = {
  en: {
    title: 'Gift tickets',
    amount: 'Tickets to give',
    amountHint: '1 to 1000 per user',
    recipients: 'Users (0 = all)',
    recipientsHint: '0 gives to every eligible user',
    confirm: 'Gift tickets',
    cancel: 'Cancel',
    working: 'Gifting…',
    invalid: 'Enter 1 to 1000 tickets, and 0 or more users.',
  },
  'zh-CN': {
    title: '赠送门票',
    amount: '赠送数量',
    amountHint: '每人 1 到 1000 张',
    recipients: '用户数（0 = 全部）',
    recipientsHint: '0 表示所有符合条件的用户',
    confirm: '确认赠送',
    cancel: '取消',
    working: '赠送中…',
    invalid: '请输入 1 到 1000 张门票，以及 0 或更多用户。',
  },
  'zh-TW': {
    title: '贈送門票',
    amount: '贈送數量',
    amountHint: '每人 1 到 1000 張',
    recipients: '用戶數（0 = 全部）',
    recipientsHint: '0 表示所有符合條件的用戶',
    confirm: '確認贈送',
    cancel: '取消',
    working: '贈送中…',
    invalid: '請輸入 1 到 1000 張門票，以及 0 或更多用戶。',
  },
  ja: {
    title: 'チケットの贈り物',
    amount: '贈る枚数',
    amountHint: '1人あたり 1〜1000 枚',
    recipients: '人数（0 = 全員）',
    recipientsHint: '0 で対象ユーザー全員に贈ります',
    confirm: '贈る',
    cancel: 'キャンセル',
    working: '贈呈中…',
    invalid: 'チケットは1〜1000枚、人数は0以上で入力してください。',
  },
  ko: {
    title: '티켓 선물',
    amount: '선물할 티켓',
    amountHint: '1인당 1~1000장',
    recipients: '인원 (0 = 전체)',
    recipientsHint: '0이면 대상 사용자 전원에게 지급',
    confirm: '선물하기',
    cancel: '취소',
    working: '선물 중…',
    invalid: '티켓은 1~1000장, 인원은 0 이상으로 입력하세요.',
  },
  ru: {
    title: 'Подарить билеты',
    amount: 'Сколько билетов',
    amountHint: 'от 1 до 1000 на пользователя',
    recipients: 'Пользователей (0 = все)',
    recipientsHint: '0 — всем подходящим пользователям',
    confirm: 'Подарить',
    cancel: 'Отмена',
    working: 'Отправляем…',
    invalid: 'Билетов от 1 до 1000, пользователей 0 или больше.',
  },
};

type FilterRenewalLocation = 'filter_expiry_notice' | 'filter_access_prompt' | 'filter_option' | 'active_filter_subscription';
type ProfileInterestCopy = {
  send: string;
  sending: string;
  sent: string;
  cooldown: string;
  unavailable: string;
  failed: string;
  received: string;
};

const PROFILE_INTEREST_COPY: Record<LangKey, ProfileInterestCopy> = {
  en: {
    send: 'Interested',
    sending: 'Sending interest…',
    sent: 'Interest sent. It will be visible for 24 hours.',
    cooldown: 'You can send interest to this profile again after 24 hours.',
    unavailable: 'Interest is temporarily unavailable. Refresh and try again.',
    failed: 'Could not send interest. Try again.',
    received: 'Interested in you',
  },
  'zh-CN': {
    send: '感兴趣',
    sending: '正在发送…',
    sent: '已发送兴趣，对方可在 24 小时内看到。',
    cooldown: '24 小时后可以再次向此用户表达兴趣。',
    unavailable: '兴趣功能暂不可用，请刷新后重试。',
    failed: '发送失败，请重试。',
    received: '对你感兴趣',
  },
  'zh-TW': {
    send: '摟屌',
    sending: '正在傳送…',
    sent: '已傳送興趣，對方可在 24 小時內看到。',
    cooldown: '24 小時後可以再次向此用戶表達興趣。',
    unavailable: '興趣功能暫時無法使用，請重新整理後再試。',
    failed: '傳送失敗，請重試。',
    received: '對你有興趣',
  },
  ja: {
    send: '興味あり',
    sending: '送信中…',
    sent: '興味を送りました。24時間表示されます。',
    cooldown: 'このプロフィールには24時間後に再度送信できます。',
    unavailable: '現在利用できません。更新してもう一度お試しください。',
    failed: '送信できませんでした。もう一度お試しください。',
    received: 'あなたに興味があります',
  },
  ko: {
    send: '관심 있음',
    sending: '보내는 중…',
    sent: '관심을 보냈습니다. 24시간 동안 표시됩니다.',
    cooldown: '24시간 후에 이 프로필에 다시 관심을 보낼 수 있습니다.',
    unavailable: '현재 사용할 수 없습니다. 새로고침 후 다시 시도하세요.',
    failed: '관심을 보내지 못했습니다. 다시 시도하세요.',
    received: '회원님에게 관심이 있습니다',
  },
  ru: {
    send: 'Интересно',
    sending: 'Отправляем…',
    sent: 'Интерес отправлен и будет виден 24 часа.',
    cooldown: 'Повторно выразить интерес этому профилю можно через 24 часа.',
    unavailable: 'Функция временно недоступна. Обновите страницу и повторите попытку.',
    failed: 'Не удалось отправить интерес. Попробуйте ещё раз.',
    received: 'Интересуется вами',
  },
};

function formatProfileInterestCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
}

type ScreenHelpSection = { title: string; description: string };
type ScreenHelpCopy = {
  open: string;
  title: string;
  intro: string;
  closeHint: string;
  nearby: ScreenHelpSection;
  filter: ScreenHelpSection;
  refresh: ScreenHelpSection;
  grid: ScreenHelpSection;
  swipe: ScreenHelpSection;
  map: ScreenHelpSection;
  invisibility: ScreenHelpSection;
  star: ScreenHelpSection;
  flying: ScreenHelpSection;
  navigation: ScreenHelpSection;
};

const SCREEN_HELP_COPY: Record<LangKey, ScreenHelpCopy> = {
  en: {
    open: 'Screen guide',
    title: 'What’s on this screen?',
    intro: 'You are viewing {view}. Here is what the controls do.',
    closeHint: 'Tap anywhere to close.',
    nearby: { title: 'Nearby count', description: 'Shows how many profiles are in your current nearby results.' },
    filter: { title: 'Filter', description: 'Choose which profiles appear. Some filter options require VIP or an active filter subscription.' },
    refresh: { title: 'Refresh', description: 'Reloads nearby profiles and their latest status.' },
    grid: { title: 'Profile tiles', description: 'Tap a tile to open that person’s profile. Dimmed tiles do not match your current filters.' },
    swipe: { title: 'Swipe discovery', description: 'Swipe left or tap Pass to skip. Swipe right or tap Interested to send a heart. Today’s deck is available once per day.' },
    map: { title: 'Map', description: 'Move around the map and tap a profile marker to open that person’s profile.' },
    invisibility: { title: 'Go invisible', description: 'Tap Grid in the bottom bar to turn your profile visibility off. If Invisibility access is not active, the app will prompt you to activate or renew it. While invisible, other users will not see you in Grid or Map, even if your Map indicator is on. You will still see your own marker on your map.' },
    star: { title: 'Star menu', description: 'Open the star button to see the wheel and the other configured features.' },
    flying: { title: 'Flying message', description: 'Use the message bar below the navigation bar to send text that moves across the screen.' },
    navigation: { title: 'Bottom navigation', description: 'Grid and Map switch views. Chat opens the bot chat, and Wallet opens the wallet connection.' },
  },
  'zh-CN': {
    open: '屏幕说明',
    title: '此页面显示什么？',
    intro: '当前页面：{view}。以下是各个控件的用途。',
    closeHint: '点击任意位置即可关闭。',
    nearby: { title: '附近人数', description: '显示当前附近结果中的个人资料数量。' },
    filter: { title: '筛选', description: '选择要显示的个人资料。部分筛选功能需要 VIP 或有效的筛选订阅。' },
    refresh: { title: '刷新', description: '重新加载附近资料及其最新状态。' },
    grid: { title: '资料卡片', description: '点击卡片查看对方资料。变暗的卡片表示不符合当前筛选条件。' },
    swipe: { title: '滑动浏览', description: '向左滑动或点“跳过”可略过资料；向右滑动或点“感兴趣”会发送爱心。每日资料清单每天可浏览一次。' },
    map: { title: '地图', description: '移动地图并点击个人资料标记来查看对方资料。' },
    invisibility: { title: '隐身', description: '点击底部导航栏的“网格”按钮关闭个人资料可见状态。若没有有效的隐身权限，应用会提示你开通或续订。隐身期间，即使地图指示灯开启，其他用户也不会在网格或地图上看到你；你仍会在自己的地图上看到自己的标记。' },
    star: { title: '星星菜单', description: '点击星星按钮查看抽奖券和其他已配置功能。' },
    flying: { title: '飞行消息', description: '使用导航栏下方的消息栏发送会在屏幕上飞过的文字。' },
    navigation: { title: '底部导航', description: '网格和地图可切换页面；聊天会打开机器人聊天，钱包会打开钱包连接。' },
  },
  'zh-TW': {
    open: '畫面說明',
    title: '這個畫面顯示什麼？',
    intro: '目前頁面：{view}。以下是各個控制項的用途。',
    closeHint: '點擊任意位置即可關閉。',
    nearby: { title: '附近人數', description: '顯示目前附近結果中的個人資料數量。' },
    filter: { title: '篩選', description: '選擇要顯示的個人資料。部分篩選功能需要 VIP 或有效的篩選訂閱。' },
    refresh: { title: '重新整理', description: '重新載入附近資料及其最新狀態。' },
    grid: { title: '資料卡片', description: '點擊卡片查看對方資料。變暗的卡片表示不符合目前的篩選條件。' },
    swipe: { title: '滑動瀏覽', description: '向左滑動或點「略過」可略過資料；向右滑動或點「感興趣」會傳送愛心。每日資料清單每天可瀏覽一次。' },
    map: { title: '地圖', description: '移動地圖並點擊個人資料標記以查看對方資料。' },
    invisibility: { title: '隱身', description: '點擊底部導覽列的「網格」按鈕關閉個人資料可見狀態。若沒有有效的隱身權限，應用程式會提示你開通或續訂。隱身期間，即使地圖指示燈已開啟，其他用戶也不會在網格或地圖上看到你；你仍會在自己的地圖上看到自己的標記。' },
    star: { title: '星星選單', description: '點擊星星按鈕查看抽獎券和其他已設定功能。' },
    flying: { title: '飛行訊息', description: '使用導覽列下方的訊息欄，傳送會在畫面上飛過的文字。' },
    navigation: { title: '底部導覽', description: '網格和地圖可切換頁面；聊天會開啟機器人聊天，錢包會開啟錢包連線。' },
  },
  ja: {
    open: '画面ガイド',
    title: 'この画面について',
    intro: '現在の画面：{view}。各ボタンの機能をご案内します。',
    closeHint: '画面のどこをタップしても閉じます。',
    nearby: { title: '近くの人数', description: '現在の近くの検索結果に含まれるプロフィール数です。' },
    filter: { title: 'フィルター', description: '表示するプロフィールを選びます。一部の項目にはVIPまたは有効なフィルター購読が必要です。' },
    refresh: { title: '更新', description: '近くのプロフィールと最新の状態を再読み込みします。' },
    grid: { title: 'プロフィール一覧', description: 'カードをタップするとプロフィールを表示します。暗く表示されたカードは現在のフィルターに一致していません。' },
    swipe: { title: 'スワイプで探す', description: '左にスワイプするか「スキップ」を押すと次へ進み、右にスワイプするか「興味あり」を押すとハートを送ります。プロフィール一覧は1日1回利用できます。' },
    map: { title: '地図', description: '地図を動かし、プロフィールのマーカーをタップすると詳細を表示します。' },
    invisibility: { title: '非表示にする', description: '下部ナビゲーションの「Grid」をタップしてプロフィールの表示をオフにします。有効な非表示アクセスがない場合、購入または更新を案内します。非表示中はMapがオンでも、他のユーザーにはグリッドにも地図にも表示されません。自分の地図では自分のマーカーが見えます。' },
    star: { title: 'スター メニュー', description: '星のボタンから抽選チケットや設定された機能を開きます。' },
    flying: { title: 'フライングメッセージ', description: 'ナビゲーションバーの下にある入力欄から、画面を横切るメッセージを送信します。' },
    navigation: { title: '下部ナビゲーション', description: 'グリッドと地図で表示を切り替えます。チャットはボットのチャット、ウォレットはウォレット接続を開きます。' },
  },
  ko: {
    open: '화면 안내',
    title: '이 화면 안내',
    intro: '현재 화면: {view}. 각 버튼의 기능을 안내합니다.',
    closeHint: '화면의 아무 곳이나 누르면 닫힙니다.',
    nearby: { title: '주변 인원 수', description: '현재 주변 검색 결과에 표시된 프로필 수입니다.' },
    filter: { title: '필터', description: '표시할 프로필을 선택합니다. 일부 필터는 VIP 또는 유효한 필터 구독이 필요합니다.' },
    refresh: { title: '새로고침', description: '주변 프로필과 최신 상태를 다시 불러옵니다.' },
    grid: { title: '프로필 타일', description: '타일을 누르면 프로필을 볼 수 있습니다. 흐리게 표시된 타일은 현재 필터와 일치하지 않습니다.' },
    swipe: { title: '스와이프 탐색', description: '왼쪽으로 넘기거나 건너뛰기를 누르면 다음 프로필로 이동하고, 오른쪽으로 넘기거나 관심 있음을 누르면 하트를 보냅니다. 프로필 목록은 하루에 한 번 이용할 수 있습니다.' },
    map: { title: '지도', description: '지도를 이동하고 프로필 표시를 누르면 해당 프로필을 볼 수 있습니다.' },
    invisibility: { title: '비공개로 전환', description: '하단 내비게이션의 Grid 버튼을 눌러 프로필 표시를 끄세요. 활성 비공개 권한이 없으면 구매 또는 갱신 안내가 표시됩니다. 비공개 중에는 Map 표시가 켜져 있어도 다른 사용자에게 그리드와 지도에 나타나지 않습니다. 본인 지도에는 본인 마커가 계속 표시됩니다.' },
    star: { title: '별 메뉴', description: '별 버튼에서 추첨 티켓과 설정된 기능을 확인할 수 있습니다.' },
    flying: { title: '플라잉 메시지', description: '내비게이션 바 아래 메시지 입력란에서 화면을 가로지르는 메시지를 보낼 수 있습니다.' },
    navigation: { title: '하단 내비게이션', description: '그리드와 지도로 화면을 전환합니다. 채팅은 봇 채팅을, 지갑은 지갑 연결을 엽니다.' },
  },
  ru: {
    open: 'Подсказка по экрану',
    title: 'Что показано на экране?',
    intro: 'Открыт раздел «{view}». Вот что делают элементы управления.',
    closeHint: 'Нажмите в любом месте, чтобы закрыть.',
    nearby: { title: 'Количество рядом', description: 'Число профилей в текущих результатах поиска поблизости.' },
    filter: { title: 'Фильтр', description: 'Выберите, какие профили показывать. Для некоторых фильтров нужен VIP или активная подписка на фильтр.' },
    refresh: { title: 'Обновить', description: 'Заново загружает профили поблизости и их актуальный статус.' },
    grid: { title: 'Карточки профилей', description: 'Нажмите карточку, чтобы открыть профиль. Затемнённые карточки не соответствуют текущим фильтрам.' },
    swipe: { title: 'Просмотр профилей', description: 'Смахните влево или нажмите «Пропустить», чтобы перейти дальше; смахните вправо или нажмите «Интересно», чтобы отправить сердечко. Список доступен раз в день.' },
    map: { title: 'Карта', description: 'Перемещайте карту и нажмите маркер профиля, чтобы открыть его.' },
    invisibility: { title: 'Режим невидимости', description: 'Нажмите «Сетка» в нижней панели, чтобы выключить видимость профиля. Если доступ к невидимости не активен, приложение предложит купить или продлить его. Пока вы скрыты, другие пользователи не увидят вас в сетке или на карте, даже если индикатор карты включён. Свой маркер на своей карте вы по-прежнему видите.' },
    star: { title: 'Меню со звездой', description: 'Нажмите кнопку со звездой, чтобы открыть билет розыгрыша и другие функции.' },
    flying: { title: 'Летающее сообщение', description: 'Отправьте текст через строку под панелью навигации — сообщение пролетит по экрану.' },
    navigation: { title: 'Нижняя навигация', description: 'Сетка и карта переключают разделы. Чат открывает чат с ботом, а кошелёк — подключение кошелька.' },
  },
};

function ScreenHelpOverlay({
  lang,
  view,
  viewLabel,
  filterEnabled,
  discoveryEnabled,
  starWheelEnabled,
  flyingMessageEnabled,
  onClose,
}: {
  lang: LangKey;
  view: 'grid' | 'swipe' | 'map';
  viewLabel: string;
  filterEnabled: boolean;
  discoveryEnabled: boolean;
  starWheelEnabled: boolean;
  flyingMessageEnabled: boolean;
  onClose: () => void;
}) {
  const copy = SCREEN_HELP_COPY[lang];
  const sections = [
    ...(discoveryEnabled ? [copy.nearby] : []),
    ...(filterEnabled ? [copy.filter] : []),
    ...(discoveryEnabled ? [copy.refresh] : []),
    ...(view === 'grid' ? [copy.grid] : view === 'swipe' ? [copy.swipe] : [copy.map]),
    ...(discoveryEnabled ? [copy.invisibility] : []),
    ...(starWheelEnabled ? [copy.star] : []),
    ...(flyingMessageEnabled ? [copy.flying] : []),
    copy.navigation,
  ];

  return (
    <dialog
      open
      autoFocus
      tabIndex={-1}
      data-testid="screen-help-overlay"
      aria-modal="true"
      aria-label={copy.title}
      onClick={onClose}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        margin: 0,
        padding: '16px',
        width: '100vw',
        height: '100dvh',
        maxWidth: 'none',
        maxHeight: 'none',
        boxSizing: 'border-box',
        border: 'none',
        backgroundColor: 'rgba(0, 0, 0, 0.78)',
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 6000,
      }}
    >
      <div style={{ width: '100%', maxWidth: '420px', maxHeight: '80vh', overflowY: 'auto', backgroundColor: '#1e1e1e', border: '1px solid #444', borderRadius: '12px', padding: '18px', boxShadow: '0 10px 40px rgba(0,0,0,0.7)' }}>
        <h2 style={{ margin: '0 0 8px', fontSize: '18px' }}>{copy.title}</h2>
        <p style={{ margin: '0 0 14px', color: '#bbb', fontSize: '13px', lineHeight: 1.45 }}>
          {copy.intro.replace('{view}', viewLabel)}
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {sections.map((section) => (
            <div key={section.title}>
              <h3 style={{ margin: '0 0 3px', fontSize: '14px', color: '#93c5fd' }}>{section.title}</h3>
              <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.45, color: '#eee' }}>{section.description}</p>
            </div>
          ))}
        </div>
        <p style={{ margin: '16px 0 0', textAlign: 'center', color: '#aaa', fontSize: '12px' }}>{copy.closeHint}</p>
      </div>
    </dialog>
  );
}

const NO_DISCOVERY_MODULES_COPY: Record<LangKey, string> = {
  en: 'No Grid & Filter or Map module is enabled for this app.',
  'zh-CN': '此应用未启用“网格与筛选”或“地图”模块。',
  'zh-TW': '此應用未啟用「網格與篩選」或「地圖」模組。',
  ja: 'このアプリではグリッド・フィルターまたは地図モジュールが有効になっていません。',
  ko: '이 앱에서 그리드·필터 또는 지도 모듈이 활성화되어 있지 않습니다.',
  ru: 'Для этого приложения не включен модуль сетки с фильтрами или карты.',
};

type FlyingMessageCopy = {
  placeholder: string;
  send: string;
  free: string;
  priceLabel: string;
  save: string;
  sending: string;
  cooldown: string;
  invoiceFallback: string;
  paymentProcessing: string;
  paymentRefunded: string;
  paymentRejected: string;
  dismiss: string;
};

type FlyingMessage = {
  id: string;
  tg_id: string;
  text: string;
  from_name: string;
  created_at: string;
  audience_bot: string;
};

type FlyingMessageTerminalOutcome = 'cancelled' | 'refunded' | 'rejected';

// The published odds, mirroring the SQL that enforces them. The server sends
// the same list back, so this is only the fallback before the first response.
const DEFAULT_SPIN_ODDS: SpinOddsSlice[] = [
  { prize: 'vip', durationDays: 30, percent: 1 },
  { prize: 'hide_age', durationDays: 30, percent: 1 },
  { prize: 'filter', durationDays: 30, percent: 1 },
  { prize: 'invisible', durationDays: 30, percent: 1 },
  { prize: 'vip', durationDays: 7, percent: 2 },
  { prize: 'hide_age', durationDays: 7, percent: 2 },
  { prize: 'filter', durationDays: 7, percent: 2 },
  { prize: 'invisible', durationDays: 7, percent: 2 },
  { prize: 'vip', durationDays: 1, percent: 3 },
  { prize: 'hide_age', durationDays: 1, percent: 3 },
  { prize: 'filter', durationDays: 1, percent: 3 },
  { prize: 'invisible', durationDays: 1, percent: 3 },
];

// The wheel's screen copy. Twelve entries, one per slice of the disc, so the
// published odds and the drawn wheel are the same list.
const spinWheelCopy: Record<LangKey, SpinWheelCopy> = {
  en: {
    menu: 'Wheel of Fortune',
    title: 'Wheel of Fortune',
    subtitle: '100 Stars or 1 TON per spin. Every spin can win VIP, age hiding, filter unlock or invisible mode.',
    spinButton: 'Spin the wheel',
    spinning: 'Spinning…',
    idle: 'Ready to spin',
    won: 'You won {prize} for {days} days!',
    lost: 'No prize this time. Try again!',
    chancesLeft: 'Spins left: {n}',
    expiresOn: 'Gift spins expire {d}',
    buyStars: 'Buy spin · 100 ⭐',
    buyTon: 'Buy spin · 1 TON',
    close: 'Close',
    noPrize: 'No prize',
    daysShort: 'd',
    prizes: {
      vip: 'VIP',
      hide_age: 'Age hidden',
      filter: 'Filter unlock',
      invisible: 'Invisible mode',
    },
  },
  'zh-CN': {
    menu: '幸运转盘',
    title: '幸运转盘',
    subtitle: '每次 100 ★ 或 1 TON。每次都有机会获得 VIP、隐藏年龄、筛选解锁或隐身模式。',
    spinButton: '转动转盘',
    spinning: '转动中…',
    idle: '可以开始',
    won: '恭喜获得 {prize}，{days} 天！',
    lost: '这次没有奖品，再试一次！',
    chancesLeft: '剩余次数：{n}',
    expiresOn: '赠送次数将于 {d} 到期',
    buyStars: '购买次数 · 100 ⭐',
    buyTon: '购买次数 · 1 TON',
    close: '关闭',
    noPrize: '无奖品',
    daysShort: '天',
    prizes: {
      vip: 'VIP',
      hide_age: '隐藏年龄',
      filter: '筛选解锁',
      invisible: '隐身模式',
    },
  },
  'zh-TW': {
    menu: '幸運轉盤',
    title: '幸運轉盤',
    subtitle: '每次 100 ★ 或 1 TON。每次都有機會獲得 VIP、隱藏年齡、篩選解鎖或隱形模式。',
    spinButton: '轉動轉盤',
    spinning: '轉動中…',
    idle: '可以開始',
    won: '恭喜獲得 {prize}，{days} 天！',
    lost: '這次沒有獎品，再試一次！',
    chancesLeft: '剩餘次數：{n}',
    expiresOn: '贈送次數將於 {d} 到期',
    buyStars: '購買次數 · 100 ⭐',
    buyTon: '購買次數 · 1 TON',
    close: '關閉',
    noPrize: '無獎品',
    daysShort: '天',
    prizes: {
      vip: 'VIP',
      hide_age: '隱藏年齡',
      filter: '篩選解鎖',
      invisible: '隱形模式',
    },
  },
  ja: {
    menu: 'ルーレット',
    title: 'ルーレット',
    subtitle: '1回100★または1 TON。VIP、年齢非表示、フィルター解除、透明化が当たります。',
    spinButton: 'ルーレットを回す',
    spinning: '回転中…',
    idle: '回せます',
    won: '{prize}を{days}日間獲得しました！',
    lost: '今回ははずれです。もう一度どうぞ！',
    chancesLeft: '残り回数: {n}',
    expiresOn: '贈られた回数は{d}まで',
    buyStars: '回数を購入 · 100 ⭐',
    buyTon: '回数を購入 · 1 TON',
    close: '閉じる',
    noPrize: 'はずれ',
    daysShort: '日',
    prizes: {
      vip: 'VIP',
      hide_age: '年齢非表示',
      filter: 'フィルター解除',
      invisible: '透明モード',
    },
  },
  ko: {
    menu: '돌림판',
    title: '돌림판',
    subtitle: '한 번에 100★ 또는 1 TON. VIP, 이름 숨기기, 필터 해제, 비공개 모드에 당첨될 수 있습니다.',
    spinButton: '돌림판 돌리기',
    spinning: '돌아가는 중…',
    idle: '돌릴 수 있습니다',
    won: '{prize} {days}일 획득!',
    lost: '이번엔 꽝입니다. 다시 도전하세요!',
    chancesLeft: '남은 횟수: {n}',
    expiresOn: '받은 횟수는 {d}까지',
    buyStars: '횟수 구매 · 100 ⭐',
    buyTon: '횟수 구매 · 1 TON',
    close: '닫기',
    noPrize: '꽝',
    daysShort: '일',
    prizes: {
      vip: 'VIP',
      hide_age: '나이 숨김',
      filter: '필터 해제',
      invisible: '비공개 모드',
    },
  },
  ru: {
    menu: 'Колесо фортуны',
    title: 'Колесо фортуны',
    subtitle: '100 ★ или 1 TON за прокрут. Призы: VIP, скрытие имени, доступ к фильтрам, невидимость.',
    spinButton: 'Крутить колесо',
    spinning: 'Крутится…',
    idle: 'Можно крутить',
    won: 'Вы выиграли {prize} на {days} дн.!',
    lost: 'В этот раз без приза. Попробуйте ещё!',
    chancesLeft: 'Осталось прокрутов: {n}',
    expiresOn: 'Подарочные прокруты действуют до {d}',
    buyStars: 'Купить прокрут · 100 ⭐',
    buyTon: 'Купить прокрут · 1 TON',
    close: 'Закрыть',
    noPrize: 'Без приза',
    daysShort: 'д',
    prizes: {
      vip: 'VIP',
      hide_age: 'Скрытие возраста',
      filter: 'Доступ к фильтрам',
      invisible: 'Невидимость',
    },
  },
};

const paymentReviewCopy: Record<LangKey, PaymentReviewCopy> = {
  en: {
    title: 'Payment review',
    privacy: 'Admin-only. Charge IDs are never returned in lookup results.',
    searchPlaceholder: 'Payment reference or Telegram user ID',
    search: 'Search',
    refresh: 'Refresh',
    loading: 'Loading payments…',
    loadError: 'Could not load payment records. Try again.',
    empty: 'No payment records found.',
    loadMore: 'Load more',
    close: 'Close',
    reference: 'Payment reference',
    telegramId: 'Telegram ID',
    type: 'Type',
    amount: 'Amount',
    status: 'Status',
    date: 'Date / time',
    passLookupTitle: 'Check pass access',
    passLookupHint: 'Search by Telegram account or charge ID. Charge IDs are used only to match receipts and are not included in results.',
    passLookupPlaceholder: 'Enter a Telegram ID or payment charge ID',
    passLookupByTelegram: 'Telegram ID',
    passLookupByCharge: 'Payment charge ID',
    passLookupProfileMissing: 'No profile found for this search.',
    passLookupReceipts: 'Hide Age / Invisibility receipts',
    passLookupNoReceipts: 'No matching pass receipts.',
    passLookupHideAge: 'Hide Age',
    passLookupInvisibility: 'Invisibility',
    passLookupEnabled: 'Enabled',
    passLookupDisabled: 'Disabled',
    passLookupActive: 'Active',
    passLookupInactive: 'Inactive',
    passLookupGridVisible: 'Grid visible',
    passLookupGridHidden: 'Grid hidden',
    passLookupExpires: 'Expires',
    passLookupNoExpiry: 'No expiry recorded',
    passLookupMoreReceipts: 'Showing the latest 25 receipts.',
    paid: 'Paid',
    fulfilled: 'Completed',
    refunded: 'Refunded',
    rejected: 'Rejected',
    pending: 'Pending',
    prechecked: 'Checking',
    cancelled: 'Cancelled',
    failed: 'Failed',
    typeLabels: {
      hide_age: 'Hide Age',
      invisible: 'Invisible',
      edit_profile: 'Edit Profile Pass',
      change_filter: 'Filter Subscription',
      change_preference: 'Preference Change',
      flying_message: 'Flying Message',
    },
  },
  'zh-CN': {
    title: '付款记录审核',
    privacy: '仅管理员可查看。查询结果不会返回付款交易编号。',
    searchPlaceholder: '付款参考号或 Telegram 用户 ID',
    search: '搜索',
    refresh: '刷新',
    loading: '正在加载付款记录…',
    loadError: '无法加载付款记录，请重试。',
    empty: '未找到付款记录。',
    loadMore: '加载更多',
    close: '关闭',
    reference: '付款参考号',
    telegramId: 'Telegram 用户 ID',
    type: '类型',
    amount: '金额',
    status: '状态',
    date: '日期 / 时间',
    passLookupTitle: '检查通行证权限',
    passLookupHint: '可按 Telegram 账号或付款交易编号搜索。交易编号仅用于比对，不会包含在结果中。',
    passLookupPlaceholder: '输入 Telegram 用户 ID 或付款交易编号',
    passLookupByTelegram: 'Telegram 用户 ID',
    passLookupByCharge: '付款交易编号',
    passLookupProfileMissing: '未找到对应的个人资料。',
    passLookupReceipts: '隐藏年龄 / 隐身付款记录',
    passLookupNoReceipts: '未找到相符的通行证付款记录。',
    passLookupHideAge: '隐藏年龄',
    passLookupInvisibility: '隐身模式',
    passLookupEnabled: '已启用',
    passLookupDisabled: '已停用',
    passLookupActive: '有效',
    passLookupInactive: '已失效',
    passLookupGridVisible: '网格可见',
    passLookupGridHidden: '网格隐藏',
    passLookupExpires: '到期时间',
    passLookupNoExpiry: '没有到期记录',
    passLookupMoreReceipts: '仅显示最近 25 条记录。',
    paid: '已付款',
    fulfilled: '已完成',
    refunded: '已退款',
    rejected: '已拒绝',
    pending: '待处理',
    prechecked: '检查中',
    cancelled: '已取消',
    failed: '失败',
    typeLabels: {
      hide_age: '隐藏年龄',
      invisible: '隐身模式',
      edit_profile: '编辑个人资料通行证',
      change_filter: '筛选订阅',
      change_preference: '更改偏好',
      flying_message: '飞行消息',
    },
  },
  'zh-TW': {
    title: '付款紀錄審核',
    privacy: '僅管理員可查看。查詢結果不會傳回付款交易編號。',
    searchPlaceholder: '付款參考號或 Telegram 使用者 ID',
    search: '搜尋',
    refresh: '重新整理',
    loading: '正在載入付款紀錄…',
    loadError: '無法載入付款紀錄，請重試。',
    empty: '找不到付款紀錄。',
    loadMore: '載入更多',
    close: '關閉',
    reference: '付款參考號',
    telegramId: 'Telegram 使用者 ID',
    type: '類型',
    amount: '金額',
    status: '狀態',
    date: '日期 / 時間',
    passLookupTitle: '檢查通行證權限',
    passLookupHint: '可按 Telegram 帳號或付款交易編號搜尋。交易編號只用於比對，不會包含在結果中。',
    passLookupPlaceholder: '輸入 Telegram 使用者 ID 或付款交易編號',
    passLookupByTelegram: 'Telegram 使用者 ID',
    passLookupByCharge: '付款交易編號',
    passLookupProfileMissing: '找不到相符的個人資料。',
    passLookupReceipts: '隱藏年齡 / 隱身付款紀錄',
    passLookupNoReceipts: '找不到相符的通行證付款紀錄。',
    passLookupHideAge: '隱藏年齡',
    passLookupInvisibility: '隱身模式',
    passLookupEnabled: '已啟用',
    passLookupDisabled: '已停用',
    passLookupActive: '有效',
    passLookupInactive: '已失效',
    passLookupGridVisible: '網格可見',
    passLookupGridHidden: '網格已隱藏',
    passLookupExpires: '到期時間',
    passLookupNoExpiry: '沒有到期紀錄',
    passLookupMoreReceipts: '只顯示最近 25 筆紀錄。',
    paid: '已付款',
    fulfilled: '已完成',
    refunded: '已退款',
    rejected: '已拒絕',
    pending: '待處理',
    prechecked: '檢查中',
    cancelled: '已取消',
    failed: '失敗',
    typeLabels: {
      hide_age: '隱藏年齡',
      invisible: '隱身模式',
      edit_profile: '編輯個人資料通行證',
      change_filter: '篩選訂閱',
      change_preference: '更改偏好',
      flying_message: '飛行訊息',
    },
  },
  ja: {
    title: '決済の確認',
    privacy: '管理者のみ利用できます。決済チャージ ID は検索結果に返しません。',
    searchPlaceholder: '決済参照番号またはTelegramユーザーID',
    search: '検索',
    refresh: '更新',
    loading: '決済記録を読み込み中…',
    loadError: '決済記録を読み込めませんでした。もう一度お試しください。',
    empty: '決済記録がありません。',
    loadMore: 'さらに表示',
    close: '閉じる',
    reference: '決済参照番号',
    telegramId: 'Telegram ID',
    type: '種類',
    amount: '金額',
    status: '状態',
    date: '日時',
    passLookupTitle: 'パスのアクセスを確認',
    passLookupHint: 'Telegram アカウントまたは決済チャージ ID で検索できます。チャージ ID は照合のみに使用し、結果には含めません。',
    passLookupPlaceholder: 'Telegram ID または決済チャージ ID を入力',
    passLookupByTelegram: 'Telegram ID',
    passLookupByCharge: '決済チャージ ID',
    passLookupProfileMissing: '該当するプロフィールが見つかりません。',
    passLookupReceipts: '年齢非表示 / 非表示モードの決済記録',
    passLookupNoReceipts: '該当するパスの決済記録はありません。',
    passLookupHideAge: '年齢非表示',
    passLookupInvisibility: '非表示モード',
    passLookupEnabled: '有効',
    passLookupDisabled: '無効',
    passLookupActive: '利用中',
    passLookupInactive: '期限切れ',
    passLookupGridVisible: 'グリッドに表示',
    passLookupGridHidden: 'グリッドに非表示',
    passLookupExpires: '有効期限',
    passLookupNoExpiry: '期限の記録なし',
    passLookupMoreReceipts: '最新 25 件のみ表示しています。',
    paid: '支払い済み',
    fulfilled: '完了',
    refunded: '返金済み',
    rejected: '拒否',
    pending: '保留中',
    prechecked: '確認中',
    cancelled: 'キャンセル済み',
    failed: '失敗',
    typeLabels: {
      hide_age: '年齢を非表示',
      invisible: '非表示モード',
      edit_profile: 'プロフィール編集パス',
      change_filter: 'フィルター購読',
      change_preference: '設定変更',
      flying_message: 'フライングメッセージ',
    },
  },
  ko: {
    title: '결제 검토',
    privacy: '관리자만 사용할 수 있습니다. 결제 거래 ID는 검색 결과에 반환되지 않습니다.',
    searchPlaceholder: '결제 참조 번호 또는 Telegram 사용자 ID',
    search: '검색',
    refresh: '새로고침',
    loading: '결제 내역을 불러오는 중…',
    loadError: '결제 내역을 불러오지 못했습니다. 다시 시도하세요.',
    empty: '결제 내역이 없습니다.',
    loadMore: '더 불러오기',
    close: '닫기',
    reference: '결제 참조 번호',
    telegramId: 'Telegram ID',
    type: '유형',
    amount: '금액',
    status: '상태',
    date: '날짜 / 시간',
    passLookupTitle: '패스 이용 권한 확인',
    passLookupHint: 'Telegram 계정 또는 결제 거래 ID로 검색할 수 있습니다. 거래 ID는 검색에만 사용되며 결과에 포함되지 않습니다.',
    passLookupPlaceholder: 'Telegram ID 또는 결제 거래 ID 입력',
    passLookupByTelegram: 'Telegram ID',
    passLookupByCharge: '결제 거래 ID',
    passLookupProfileMissing: '검색 결과 프로필이 없습니다.',
    passLookupReceipts: '나이 숨기기 / 비공개 모드 결제 내역',
    passLookupNoReceipts: '일치하는 패스 결제 내역이 없습니다.',
    passLookupHideAge: '나이 숨기기',
    passLookupInvisibility: '비공개 모드',
    passLookupEnabled: '사용',
    passLookupDisabled: '사용 안 함',
    passLookupActive: '활성',
    passLookupInactive: '비활성',
    passLookupGridVisible: '그리드에 표시',
    passLookupGridHidden: '그리드에서 숨김',
    passLookupExpires: '만료',
    passLookupNoExpiry: '만료 기록 없음',
    passLookupMoreReceipts: '최근 25개 내역만 표시합니다.',
    paid: '결제됨',
    fulfilled: '완료',
    refunded: '환불됨',
    rejected: '거부됨',
    pending: '대기 중',
    prechecked: '확인 중',
    cancelled: '취소됨',
    failed: '실패',
    typeLabels: {
      hide_age: '나이 숨기기',
      invisible: '비공개 모드',
      edit_profile: '프로필 수정 패스',
      change_filter: '필터 구독',
      change_preference: '선호도 변경',
      flying_message: '플라잉 메시지',
    },
  },
  ru: {
    title: 'Проверка платежей',
    privacy: 'Доступно только администраторам. ID платежей не возвращаются в результатах поиска.',
    searchPlaceholder: 'Номер платежа или ID пользователя Telegram',
    search: 'Найти',
    refresh: 'Обновить',
    loading: 'Загрузка платежей…',
    loadError: 'Не удалось загрузить платежи. Попробуйте ещё раз.',
    empty: 'Записи о платежах не найдены.',
    loadMore: 'Показать ещё',
    close: 'Закрыть',
    reference: 'Номер платежа',
    telegramId: 'ID Telegram',
    type: 'Тип',
    amount: 'Сумма',
    status: 'Статус',
    date: 'Дата и время',
    passLookupTitle: 'Проверить доступ по пропускам',
    passLookupHint: 'Поиск по аккаунту Telegram или ID платежа. ID используется только для сопоставления и не включается в результаты.',
    passLookupPlaceholder: 'Введите Telegram ID или ID платежа',
    passLookupByTelegram: 'ID Telegram',
    passLookupByCharge: 'ID платежа',
    passLookupProfileMissing: 'Профиль не найден.',
    passLookupReceipts: 'Платежи за скрытие возраста / невидимость',
    passLookupNoReceipts: 'Платежи за эти пропуски не найдены.',
    passLookupHideAge: 'Скрытие возраста',
    passLookupInvisibility: 'Невидимость',
    passLookupEnabled: 'Включено',
    passLookupDisabled: 'Выключено',
    passLookupActive: 'Активно',
    passLookupInactive: 'Неактивно',
    passLookupGridVisible: 'Профиль виден в сетке',
    passLookupGridHidden: 'Профиль скрыт в сетке',
    passLookupExpires: 'Истекает',
    passLookupNoExpiry: 'Срок не указан',
    passLookupMoreReceipts: 'Показаны последние 25 записей.',
    paid: 'Оплачено',
    fulfilled: 'Выполнено',
    refunded: 'Возвращено',
    rejected: 'Отклонено',
    pending: 'Ожидает',
    prechecked: 'Проверяется',
    cancelled: 'Отменено',
    failed: 'Не удалось',
    typeLabels: {
      hide_age: 'Скрытие возраста',
      invisible: 'Режим невидимости',
      edit_profile: 'Доступ к редактированию профиля',
      change_filter: 'Подписка на фильтры',
      change_preference: 'Изменение предпочтений',
      flying_message: 'Летающее сообщение',
    },
  },
};

function parsePaymentReviewPage(value: unknown): {
  payments: PaymentRecord[];
  hasMore: boolean;
} {
  const page = value as { payments?: unknown; hasMore?: unknown } | null;
  if (!page || !Array.isArray(page.payments) || typeof page.hasMore !== 'boolean') {
    throw new Error('Invalid payment review response');
  }
  const payments = page.payments.map((raw): PaymentRecord => {
    const row = raw as Partial<PaymentRecord> | null;
    if (!row ||
        typeof row.paymentId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.paymentId) ||
        typeof row.telegramId !== 'string' ||
        !/^[0-9]{1,20}$/.test(row.telegramId) ||
        typeof row.type !== 'string' ||
        !/^[a-z][a-z0-9_-]{0,47}$/.test(row.type) ||
        (row.amount !== null && (typeof row.amount !== 'number' || !Number.isSafeInteger(row.amount) || row.amount < 0)) ||
        typeof row.currency !== 'string' ||
        !/^[A-Z]{3}$/.test(row.currency) ||
        typeof row.status !== 'string' ||
        !/^[a-z][a-z0-9_-]{0,47}$/.test(row.status) ||
        (row.occurredAt !== null &&
          (typeof row.occurredAt !== 'string' || !Number.isFinite(Date.parse(row.occurredAt))))) {
      throw new Error('Invalid payment review record');
    }
    return {
      paymentId: row.paymentId,
      telegramId: row.telegramId,
      type: row.type,
      amount: row.amount,
      currency: row.currency,
      status: row.status,
      occurredAt: row.occurredAt,
    };
  });
  return { payments, hasMore: page.hasMore };
}

function parsePassPaymentLookup(value: unknown): PassPaymentLookup {
  const result = value as Partial<PassPaymentLookup> | null;
  if (!result ||
      (result.telegramId !== null &&
        (typeof result.telegramId !== 'string' || !/^[0-9]{1,20}$/.test(result.telegramId))) ||
      !Array.isArray(result.receipts) ||
      typeof result.hasMore !== 'boolean' ||
      (result.currentAccess !== null && typeof result.currentAccess !== 'object')) {
    throw new Error('Invalid pass payment lookup response');
  }

  const receipts = result.receipts.map((raw): PassPaymentLookup['receipts'][number] => {
    const receipt = raw as Partial<PassPaymentLookup['receipts'][number]> | null;
    if (!receipt ||
        typeof receipt.paymentId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(receipt.paymentId) ||
        typeof receipt.telegramId !== 'string' ||
        !/^[0-9]{1,20}$/.test(receipt.telegramId) ||
        (receipt.product !== 'hide_age' && receipt.product !== 'invisible') ||
        typeof receipt.amount !== 'number' ||
        !Number.isSafeInteger(receipt.amount) ||
        receipt.amount < 0 ||
        typeof receipt.currency !== 'string' ||
        !/^[A-Z]{3}$/.test(receipt.currency) ||
        typeof receipt.status !== 'string' ||
        !/^[a-z][a-z0-9_-]{0,47}$/.test(receipt.status) ||
        (receipt.occurredAt !== null &&
          (typeof receipt.occurredAt !== 'string' ||
            !Number.isFinite(Date.parse(receipt.occurredAt))))) {
      throw new Error('Invalid pass payment receipt');
    }
    return {
      paymentId: receipt.paymentId,
      telegramId: receipt.telegramId,
      product: receipt.product,
      amount: receipt.amount,
      currency: receipt.currency,
      status: receipt.status,
      occurredAt: receipt.occurredAt,
    };
  });

  let currentAccess: PassPaymentLookup['currentAccess'] = null;
  if (result.currentAccess !== null) {
    const access = result.currentAccess as PassPaymentLookup['currentAccess'];
    const validExpiry = (expiry: unknown): expiry is string | null =>
      expiry === null ||
      (typeof expiry === 'string' && Number.isFinite(Date.parse(expiry)));
    if (!access ||
        typeof access.hideAge?.enabled !== 'boolean' ||
        typeof access.hideAge?.active !== 'boolean' ||
        !validExpiry(access.hideAge?.expiresAt) ||
        typeof access.invisibility?.gridVisible !== 'boolean' ||
        typeof access.invisibility?.active !== 'boolean' ||
        !validExpiry(access.invisibility?.expiresAt)) {
      throw new Error('Invalid current pass access state');
    }
    currentAccess = {
      hideAge: {
        enabled: access.hideAge.enabled,
        active: access.hideAge.active,
        expiresAt: access.hideAge.expiresAt,
      },
      invisibility: {
        gridVisible: access.invisibility.gridVisible,
        active: access.invisibility.active,
        expiresAt: access.invisibility.expiresAt,
      },
    };
  }

  return {
    telegramId: result.telegramId ?? null,
    receipts,
    hasMore: result.hasMore,
    currentAccess,
  };
}

const flyingMessageCopy: Record<LangKey, FlyingMessageCopy> = {
  en: {
    placeholder: 'Send a flying message…', send: 'Send', free: 'FREE',
    priceLabel: 'Flying message price (Stars)', save: 'Save', sending: 'Sending…',
    cooldown: 'Send again in {seconds}s', invoiceFallback: 'Complete the invoice in Telegram. Your message appears after payment is confirmed.',
    paymentProcessing: 'Payment received; your message is still being confirmed.',
    paymentRefunded: 'Your payment was refunded. No message was sent; your draft is still here.',
    paymentRejected: 'The payment was rejected. No message was sent; your draft is still here.',
    dismiss: 'Dismiss',
  },
  'zh-CN': {
    placeholder: '发送飞行消息…', send: '发送', free: '免费',
    priceLabel: '飞行消息价格（Stars）', save: '保存', sending: '发送中…',
    cooldown: '{seconds} 秒后可再次发送', invoiceFallback: '请在 Telegram 中完成付款。确认付款后消息将显示。',
    paymentProcessing: '已收到付款，正在确认您的消息。',
    paymentRefunded: '付款已退款。消息未发送，草稿仍保留在输入框中。',
    paymentRejected: '付款未获接受。消息未发送，草稿仍保留在输入框中。',
    dismiss: '关闭',
  },
  'zh-TW': {
    placeholder: '傳送飛行訊息…', send: '傳送', free: '免費',
    priceLabel: '飛行訊息價格（Stars）', save: '儲存', sending: '傳送中…',
    cooldown: '{seconds} 秒後可再次傳送', invoiceFallback: '請在 Telegram 中完成付款。確認付款後訊息將顯示。',
    paymentProcessing: '已收到付款，正在確認您的訊息。',
    paymentRefunded: '款項已退款。訊息未傳送，草稿仍保留在輸入框中。',
    paymentRejected: '付款未獲接受。訊息未傳送，草稿仍保留在輸入框中。',
    dismiss: '關閉',
  },
  ja: {
    placeholder: 'フライングメッセージを送信…', send: '送信', free: '無料',
    priceLabel: 'フライングメッセージの料金（Stars）', save: '保存', sending: '送信中…',
    cooldown: 'あと {seconds} 秒で送信できます', invoiceFallback: 'Telegramで支払いを完了してください。決済確認後にメッセージが表示されます。',
    paymentProcessing: '支払いを受け付けました。メッセージを確認中です。',
    paymentRefunded: 'お支払いは返金されました。メッセージは送信されず、下書きは入力欄に残っています。',
    paymentRejected: '決済は受け付けられませんでした。メッセージは送信されず、下書きは入力欄に残っています。',
    dismiss: '閉じる',
  },
  ko: {
    placeholder: '플라잉 메시지 보내기…', send: '보내기', free: '무료',
    priceLabel: '플라잉 메시지 가격(Stars)', save: '저장', sending: '전송 중…',
    cooldown: '{seconds}초 후 다시 보낼 수 있습니다', invoiceFallback: 'Telegram에서 결제를 완료하세요. 결제가 확인되면 메시지가 표시됩니다.',
    paymentProcessing: '결제가 접수되었습니다. 메시지를 확인 중입니다.',
    paymentRefunded: '결제가 환불되었습니다. 메시지는 전송되지 않았으며 초안은 입력란에 남아 있습니다.',
    paymentRejected: '결제가 거부되었습니다. 메시지는 전송되지 않았으며 초안은 입력란에 남아 있습니다.',
    dismiss: '닫기',
  },
  ru: {
    placeholder: 'Отправить летящее сообщение…', send: 'Отправить', free: 'БЕСПЛАТНО',
    priceLabel: 'Цена сообщения (Stars)', save: 'Сохранить', sending: 'Отправка…',
    cooldown: 'Повторная отправка через {seconds} с', invoiceFallback: 'Завершите оплату в Telegram. Сообщение появится после подтверждения.',
    paymentProcessing: 'Оплата получена, сообщение ещё подтверждается.',
    paymentRefunded: 'Оплата возвращена. Сообщение не отправлено; черновик остался в поле ввода.',
    paymentRejected: 'Платёж отклонён. Сообщение не отправлено; черновик остался в поле ввода.',
    dismiss: 'Закрыть',
  },
};

const translations: Record<LangKey, Record<string, string>> = {
  'en': {
    profileImage: 'Profile image', period_1d: '1 day', loading: 'Loading app...', locationRequired: 'Location Access Required', locationMessage: "Location permission is mandatory to use Who's Nearby. Please enable location access in your browser or Telegram settings and restart the app.", accessDenied: 'Access Denied', underageMessage: 'The app is for adults only. Access has been locked for this account due to age restrictions.', completeProfile: 'Complete Your Profile', profileWarning: 'Warning: This cannot be changed in the future. Information entered here affects who you can see and interact with.', dob: 'Date of Birth:', imA: "I'm a", seeking: 'seeking', man: 'man', woman: 'woman', nonBinary: 'non-binary', men: 'men', women: 'women', everyone: 'everyone', height: 'Height:', selectHeight: 'Select height', weight: 'Weight:', selectWeight: 'Select weight', tapToChange: 'tap to change your preference:', status: 'Status:', justBrowsing: 'Just browsing', lookingChatCam: 'Looking to chat/cam online', lookingToMeet: 'Looking to meet', saveProfile: 'Save Profile & Continue', whosNearby: "Who's Nearby", filter: 'Filter', refresh: 'Refresh', grid: 'Grid', chat: 'Chat', map: 'Map', wallet: 'Wallet', filterUsers: 'Filter Users', ageRange: 'Age Range', preferenceMatcher: 'Preference Matcher', rolePreference: 'Role Preference', safetyPreference: 'Safety Preference', playstylePreference: 'Playstyle Preference', groupSize: 'Group Size', ageHidden: 'Age Hidden (Click to Show)', ageShown: 'Age Shown (Click to Hide)', expires: 'Expires:', sendMessage: 'Send Message', iGotStuff: 'I got stuff', unlockPreferencePrompt: 'Changing your profile/preferences requires a one-time payment of 1000 Telegram Stars. Proceed to payment?', invisiblePrompt: 'Going invisible requires a 30-day subscription for 3000 Telegram Stars. Proceed to payment?', hideAgePrompt: 'Hiding your age for 30 days costs 1000 Telegram Stars. Proceed to payment?', filterSubPrompt: 'Customizing this filter requires a subscription. Proceed to payment?', paymentCancelled: 'Payment was cancelled or failed.', paymentProcessing: 'Payment received; access is still updating. Please refresh shortly.', errorSaving: 'Error saving profile:', fillAll: 'Please fill in all required questions to continue.', 'Versatile': 'Versatile', 'Top': 'Top', 'Bottom': 'Bottom', 'Side': 'Side', 'VT': 'Vers / Top', 'VB': 'Vers / Bottom', 'Safe': 'Safe (Condoms)', 'Raw': 'Raw (Bareback)', 'Clean': 'No Drugs', 'Party': 'Party (Chemsex)', 'Party✓': 'Party✓', '1on1_setup': '1-on-1 (only)', 'group_setup': 'group (only)', 'DoesntMatter_setup': "Doesn't matter", '1on1': '1-on-1', 'group': 'group', 'DoesntMatter': "Doesn't matter", 'Host': 'Host', 'Travel': 'Travel', 'Off': 'Off', 'Anywhere': 'Anywhere', 'Role': 'Role', 'Safety': 'Safety', 'Playstyle': 'Playstyle', 'How Many': 'How Many', 'Where': 'Where', you: 'You', away: 'away', online: 'Online', offline: 'Offline', mAgo: '{n}m ago', hAgo: '{n}h ago', dAgo: '{n}d ago', m2m: 'M2M', admin: 'Admin', unsubscribed: 'Unsubscribed', subscribedUntil: 'Subscribed until {d}', expired: 'Expired', privateNote: 'Private note', notePlaceholder: 'Private note (100 chars max)', gamesApps: 'Games & Apps', resetProfile: 'Reset Profile', selectedUser: 'Selected user: {n}', resetFailed: 'Reset failed.', vip: 'VIP', vipUnlimited: 'VIP · ∞', adminMenu: 'Admin Menu', adminVipList: 'Admin / VIP List', owner: 'Owner', addRole: 'Add', removeRole: 'Remove', roleUsernamePlaceholder: 'username (without @)', roleUpdateFailed: 'Update failed.', ownerImmutable: 'The owner role cannot be changed.', noRolesYet: 'No admins or VIPs yet.', close: 'Close', period_1w: '1 week', period_1mo: '1 month', period_1y: '1 year', roleTypeLabel: 'Role', vipDurationLabel: 'Duration', noExpiry: 'No expiry', vipNoExpiry: 'No expiry', vipExpires: 'Expires', vipExpired: 'Expired'
  }, 'zh-CN': {
    profileImage: '个人资料图片', paymentProcessing: '已收到付款，访问权限仍在更新。请稍后刷新。', resetProfile: '重置个人资料', period_1d: '1 天', loading: '正在加载应用...', locationRequired: '需要位置权限', locationMessage: '使用"附近"功能必须获得位置权限。请在浏览器或 Telegram 设置中启用位置访问并重新启动应用。', accessDenied: '拒绝访问', underageMessage: '本应用仅限成年人使用。由于年龄限制，该账户已被锁定。', completeProfile: '完善您的个人资料', profileWarning: '警告：此信息将来无法更改。此处填写的内容会影响您可以看到和互动的用户。', dob: '出生日期：', imA: '我是', seeking: '寻找', man: '男性', woman: '女性', nonBinary: '非二元性别', men: '男性', women: '女性', everyone: '所有人', height: '身高：', selectHeight: '选择身高', weight: '体重：', selectWeight: '选择体重', tapToChange: '点击更改您的偏好：', status: '状态：', justBrowsing: '只是看看', lookingChatCam: '想在线聊天/视频', lookingToMeet: '想见面', saveProfile: '保存资料并继续', whosNearby: '附近的人', filter: '筛选', refresh: '刷新', grid: '网格', chat: '聊天', map: '地图', wallet: '钱包', filterUsers: '筛选用户', ageRange: '年龄范围', preferenceMatcher: '偏好匹配器', rolePreference: '角色偏好', safetyPreference: '安全偏好', playstylePreference: '游戏风格偏好', groupSize: '群组人数', ageHidden: '年龄已隐藏', ageShown: '年龄已显示', expires: '到期时间：', sendMessage: '发送消息', iGotStuff: '我有货', unlockPreferencePrompt: '更改个人资料与偏好需要支付 1000 Telegram Stars。是否继续支付？', invisiblePrompt: '隐身需要订阅 30 天，费用为 3000 Telegram Stars。是否继续支付？', hideAgePrompt: '隐藏年龄需要订阅 30 天，费用为 1000 Telegram Stars。是否继续支付？', filterSubPrompt: '自定义此筛选条件需要订阅。是否继续支付？', paymentCancelled: '支付已取消或失败。', errorSaving: '保存资料出错：', fillAll: '请填写所有必填问题以继续。', 'Versatile': '0.5 (可攻可受)', 'Top': '1 (攻)', 'Bottom': '0 (受)', 'Side': 'Side (边缘)', 'VT': '可攻可受 / 攻', 'VB': '可攻可受 / 受', 'Safe': 'Safe (戴套)', 'Raw': 'Raw (无套)', 'Clean': '不使用毒品', 'Party': 'Party (嗨药)', 'Party✓': 'Party✓', '1on1_setup': '单对单 (仅限1on1)', 'group_setup': '群组 (仅限群组)', 'DoesntMatter_setup': '无所谓', '1on1': '一对一', 'group': '群组', 'DoesntMatter': '无所谓', 'Host': '提供场地 (Host)', 'Travel': '上门 (Travel)', 'Off': '关闭', 'Anywhere': '任意', 'Role': '角色', 'Safety': '安全', 'Playstyle': '风格', 'How Many': '人数', 'Where': '地点', you: '你', away: '远', online: '在线', offline: '离线', mAgo: '{n}分钟前', hAgo: '{n}小时前', dAgo: '{n}天前', m2m: '男找男 (M2M)', admin: '管理员', unsubscribed: '未订阅', subscribedUntil: '已订阅至 {d}', expired: '已过期', privateNote: '私密备注', notePlaceholder: '私密备注 (最多100字)', gamesApps: '游戏和应用', selectedUser: '已选中用户：{n}', resetFailed: '重置失败。', vip: 'VIP', vipUnlimited: 'VIP · ∞', adminMenu: '管理菜单', adminVipList: '管理员 / VIP 列表', owner: '拥有者', addRole: '添加', removeRole: '移除', roleUsernamePlaceholder: '用户名（不含 @）', roleUpdateFailed: '更新失败。', ownerImmutable: '拥有者角色无法更改。', noRolesYet: '暂无管理员或 VIP。', close: '关闭', period_1w: '1 周', period_1mo: '1 个月', period_1y: '1 年', roleTypeLabel: '类型', vipDurationLabel: '时长', noExpiry: '永不过期', vipNoExpiry: '永不过期', vipExpires: '到期', vipExpired: '已过期'
  }, 'zh-TW': {
    profileImage: '個人資料照片', paymentProcessing: '已收到付款，存取權限仍在更新。請稍後重新整理。', resetProfile: '重設個人資料', period_1d: '1 天', loading: '正在載入應用程式...', locationRequired: '需要位置權限', locationMessage: '使用「附近」功能必須獲得位置權限。請在瀏覽器或 Telegram 設定中啟用位置存取並重新啟動應用程式。', accessDenied: '存取被拒', underageMessage: '本應用程式僅限成年人使用。由於年齡限制，該帳戶已被鎖定。', completeProfile: '完善您的個人資料', profileWarning: '警告：此資訊未來無法更改。此處填寫的內容會影響您可以看到和互動的使用者。', dob: '出生日期：', imA: '我是', seeking: '尋找', man: '男性', woman: '女性', nonBinary: '非二元性別', men: '男性', women: '女性', everyone: '所有人', height: '身高：', selectHeight: '選擇身高', weight: '體重：', selectWeight: '選擇體重', tapToChange: '點擊更改您的偏好：', status: '狀態：', justBrowsing: '只是看看', lookingChatCam: '想在線聊天/視訊', lookingToMeet: '想見面', saveProfile: '儲存資料並繼續', whosNearby: '附近的人', filter: '篩選', refresh: '重新整理', grid: '網格', chat: '聊天', map: '地圖', wallet: '錢包', filterUsers: '篩選使用者', ageRange: '年齡範圍', preferenceMatcher: '偏好匹配器', rolePreference: '角色偏好', safetyPreference: '安全偏好', playstylePreference: '風格偏好', groupSize: '群組人數', ageHidden: '年齡已隱藏', ageShown: '年齡已顯示', expires: '到期時間：', sendMessage: '傳送訊息', iGotStuff: '我有貨', unlockPreferencePrompt: '更改個人資料與偏好需要支付 1000 Telegram Stars。是否繼續支付？', invisiblePrompt: '隱身需要訂閱 30 天，費用為 3000 Telegram Stars。是否繼續支付？', hideAgePrompt: '隱藏年齡需要訂閱 30 天，費用為 1000 Telegram Stars。是否繼續支付？', filterSubPrompt: '自訂此篩選條件需要訂閱。是否繼續支付？', paymentCancelled: '付款已取消或失敗。', errorSaving: '儲存資料出錯：', fillAll: '請填寫所有必填問題以繼續。', 'Versatile': '0.5 (不分)', 'Top': '1 (頂)', 'Bottom': '0 (底)', 'Side': 'Side (邊緣)', 'VT': '不分 / 頂', 'VB': '不分 / 底', 'Safe': 'Safe (戴套)', 'Raw': 'Raw (無套)', 'Clean': '不使用毒品', 'Party': 'Party (嗨藥/煙)', 'Party✓': 'Party✓', '1on1_setup': '單對單 (僅限1on1)', 'group_setup': '群組 (僅限群組)', 'DoesntMatter_setup': '無所謂', '1on1': '單對單', 'group': '群組', 'DoesntMatter': '無所謂', 'Host': '提供場地 (Host)', 'Travel': '上門 (Travel)', 'Off': '關閉', 'Anywhere': '任意', 'Role': '角色', 'Safety': '安全', 'Playstyle': '風格', 'How Many': '人數', 'Where': '地點', you: '你', away: '遠', online: '在線', offline: '離線', mAgo: '{n}分鐘前', hAgo: '{n}小時前', dAgo: '{n}天前', m2m: '男找男 (M2M)', admin: '管理員', unsubscribed: '未訂閱', subscribedUntil: '已訂閱至 {d}', expired: '已過期', privateNote: '私密備註', notePlaceholder: '私密備註 (最多100字)', gamesApps: '遊戲和應用', selectedUser: '已選中用戶: {n}', resetFailed: '重置失敗。', vip: 'VIP', vipUnlimited: 'VIP · ∞', adminMenu: '管理選單', adminVipList: '管理員 / VIP 列表', owner: '擁有者', addRole: '新增', removeRole: '移除', roleUsernamePlaceholder: '用戶名（不含 @）', roleUpdateFailed: '更新失敗。', ownerImmutable: '擁有者角色無法更改。', noRolesYet: '暫無管理員或 VIP。', close: '關閉', period_1w: '1 週', period_1mo: '1 個月', period_1y: '1 年', roleTypeLabel: '類型', vipDurationLabel: '時長', noExpiry: '永不過期', vipNoExpiry: '永不過期', vipExpires: '到期', vipExpired: '已過期'
  }, 'ja': {
    profileImage: 'プロフィール画像', paymentProcessing: '支払いを受け付けました。アクセス権を更新中です。しばらくしてから再読み込みしてください。', resetProfile: 'プロフィールをリセット', period_1d: '1 日', loading: 'アプリを読み込んでいます...', locationRequired: '位置情報のアクセスが必要です', locationMessage: '位置情報の許可が必須です。ブラウザまたは Telegram の設定で位置情報を有効にし、アプリを再起動してください。', accessDenied: 'アクセスが拒否されました', underageMessage: 'このアプリは成人向けです。年齢制限により、このアカウントのアクセスはロックされました。', completeProfile: 'プロフィールを完成させる', profileWarning: '警告：これは後から変更できません。ここで入力した情報は、表示・交流できる相手に影響します。', dob: '生年月日：', imA: '私は', seeking: '探しています：', man: '男性', woman: '女性', nonBinary: 'ノンバイナリー', men: '男性', women: '女性', everyone: 'すべての人', height: '身長：', selectHeight: '身長を選択', weight: '体重：', selectWeight: '体重を選択', tapToChange: 'タップして好みを変更：', status: 'ステータス：', justBrowsing: '見ているだけ', lookingChatCam: 'オンラインでチャット/カムしたい', lookingToMeet: '会いたい', saveProfile: 'プロフィールを保存して続ける', whosNearby: '近くの人', filter: 'フィルター', refresh: '更新', grid: 'グリッド', chat: 'チャット', map: 'マップ', wallet: 'ウォレット', filterUsers: 'ユーザーをフィルター', ageRange: '年齢層', preferenceMatcher: '好みマッチング', rolePreference: 'ロールの好み', safetyPreference: '安全の好み', playstylePreference: 'プレイスタイルの好み', groupSize: 'グループサイズ', ageHidden: '年齢非表示', ageShown: '年齢表示', expires: '有効期限：', sendMessage: 'メッセージを送る', iGotStuff: '持ってるよ', unlockPreferencePrompt: 'プロフィールの変更には1000 Starsが必要です。', invisiblePrompt: '透明化には3000 Starsが必要です。', hideAgePrompt: '年齢非表示には1000 Starsが必要です。', filterSubPrompt: 'フィルターのカスタマイズにはサブスクリプションが必要です。', paymentCancelled: '支払いがキャンセルされました。', errorSaving: 'エラー：', fillAll: 'すべての必須項目を入力してください。', 'Versatile': 'リバ (Vers)', 'Top': 'タチ (Top)', 'Bottom': 'ネコ (Btm)', 'Side': 'サイド (Side)', 'VT': 'リバ/タチ (VT)', 'VB': 'リバ/ネコ (VB)', 'Safe': 'ゴムあり (Safe)', 'Raw': '生/中出し (Raw)', 'Clean': '薬物なし', 'Party': 'ケミ (Party)', 'Party✓': 'Party✓', '1on1_setup': '1対1のみ', 'group_setup': 'グループのみ', 'DoesntMatter_setup': 'こだわらない', '1on1': '1対1', 'group': 'グループ', 'DoesntMatter': 'こだわらない', 'Host': '部屋あり (Host)', 'Travel': '訪問 (Travel)', 'Off': 'オフ', 'Anywhere': 'どこでも', 'Role': '役割', 'Safety': '安全', 'Playstyle': 'スタイル', 'How Many': '人数', 'Where': '場所', you: 'あなた', away: '先', online: 'オンライン', offline: 'オフライン', mAgo: '{n}分前', hAgo: '{n}時間前', dAgo: '{n}日前', m2m: '男×男 (M2M)', admin: '管理者', unsubscribed: '未購読', subscribedUntil: '購読期限: {d}', expired: '期限切れ', privateNote: 'プライベートメモ', notePlaceholder: 'プライベートメモ（最大100文字）', gamesApps: 'ゲーム&アプリ', selectedUser: '選択したユーザー: {n}', resetFailed: 'リセットに失敗しました。', vip: 'VIP', vipUnlimited: 'VIP · ∞', adminMenu: '管理メニュー', adminVipList: '管理者 / VIP リスト', owner: 'オーナー', addRole: '追加', removeRole: '削除', roleUsernamePlaceholder: 'ユーザー名（@なし）', roleUpdateFailed: '更新に失敗しました。', ownerImmutable: 'オーナー権限は変更できません。', noRolesYet: '管理者または VIP はまだいません。', close: '閉じる', period_1w: '1 週間', period_1mo: '1 か月', period_1y: '1 年', roleTypeLabel: '種類', vipDurationLabel: '期間', noExpiry: '無期限', vipNoExpiry: '無期限', vipExpires: '有効期限', vipExpired: '期限切れ'
  }, 'ko': {
    profileImage: '프로필 사진', paymentProcessing: '결제가 확인되었습니다. 이용 권한이 업데이트 중입니다. 잠시 후 새로고침해 주세요.', resetProfile: '프로필 초기화', period_1d: '1일', loading: '앱 로딩 중...', locationRequired: '위치 접근 권한 필요', locationMessage: '위치 권한이 필수입니다. 브라우저 또는 Telegram 설정에서 위치 접근을 허용하고 앱을 다시 시작하세요.', accessDenied: '접근 거부됨', underageMessage: '이 앱은 성인 전용입니다. 연령 제한으로 이 계정은 잠겼습니다.', completeProfile: '프로필 완성하기', profileWarning: '경고: 이는 나중에 변경할 수 없습니다. 여기 입력한 정보는 볼 수 있고 상호작용할 수 있는 상대에게 영향을 줍니다.', dob: '생년월일:', imA: '나는', seeking: '찾는 대상:', man: '남성', woman: '여성', nonBinary: '논바이너리', men: '남성', women: '여성', everyone: '모두', height: '키:', selectHeight: '키 선택', weight: '체중:', selectWeight: '체중 선택', tapToChange: '탭하여 선호도 변경:', status: '상태:', justBrowsing: '둘러보는 중', lookingChatCam: '온라인 채팅/캠 원함', lookingToMeet: '만남 원함', saveProfile: '프로필 저장 및 계속', whosNearby: '내 주변', filter: '필터', refresh: '새로고침', grid: '그리드', chat: '채팅', map: '지도', wallet: '지갑', filterUsers: '사용자 필터', ageRange: '연령대', preferenceMatcher: '취향 매칭', rolePreference: '포지션 선호', safetyPreference: '안전 선호', playstylePreference: '플레이스타일 선호', groupSize: '그룹 인원', ageHidden: '나이 숨김', ageShown: '나이 표시', expires: '만료일:', sendMessage: '메시지 보내기', iGotStuff: '나 있음', unlockPreferencePrompt: '프로필 변경 1000 Stars 결제?', invisiblePrompt: '숨김 모드 3000 Stars 결제?', hideAgePrompt: '나이 숨기기 1000 Stars 결제?', filterSubPrompt: '필터 변경 구독 필요.', paymentCancelled: '결제 취소됨.', errorSaving: '오류:', fillAll: '필수 항목을 입력해주세요.', 'Versatile': '올 (Vers)', 'Top': '탑 (Top)', 'Bottom': '바텀 (Btm)', 'Side': '사이드 (Side)', 'VT': '버스/탑 (VT)', 'VB': '버스/바텀 (VB)', 'Safe': '안전/콘돔 (Safe)', 'Raw': '노콘 (Raw)', 'Clean': '약물 사용 안 함', 'Party': '파티/약 (Party)', 'Party✓': 'Party✓', '1on1_setup': '1대1 (전용)', 'group_setup': '그룹 (전용)', 'DoesntMatter_setup': '상관없음', '1on1': '1대1', 'group': '그룹', 'DoesntMatter': '상관없음', 'Host': '호스트 (방 있음)', 'Travel': '이동가능 (Travel)', 'Off': '꺼짐', 'Anywhere': '상관없음', 'Role': '포지션', 'Safety': '안전', 'Playstyle': '스타일', 'How Many': '인원', 'Where': '장소', you: '나', away: '거리', online: '온라인', offline: '오프라인', mAgo: '{n}분 전', hAgo: '{n}시간 전', dAgo: '{n}일 전', m2m: '남↔남 (M2M)', admin: '관리자', unsubscribed: '미구독', subscribedUntil: '구독 만료: {d}', expired: '만료됨', privateNote: '개인 메모', notePlaceholder: '개인 메모 (최대 100자)', gamesApps: '게임 & 앱', selectedUser: '선택한 사용자: {n}', resetFailed: '초기화에 실패했습니다.', vip: 'VIP', vipUnlimited: 'VIP · ∞', adminMenu: '관리자 메뉴', adminVipList: '관리자 / VIP 목록', owner: '소유자', addRole: '추가', removeRole: '삭제', roleUsernamePlaceholder: '사용자명 (@ 제외)', roleUpdateFailed: '업데이트 실패.', ownerImmutable: '소유자 권한은 변경할 수 없습니다.', noRolesYet: '아직 관리자나 VIP가 없습니다.', close: '닫기', period_1w: '1주', period_1mo: '1개월', period_1y: '1년', roleTypeLabel: '유형', vipDurationLabel: '기간', noExpiry: '만료 없음', vipNoExpiry: '만료 없음', vipExpires: '만료', vipExpired: '만료됨'
  }, 'ru': {
    profileImage: 'Фото профиля', paymentProcessing: 'Платёж получен, доступ ещё обновляется. Обновите страницу немного позже.', resetProfile: 'Сбросить профиль', period_1d: '1 день', loading: 'Загрузка...', locationRequired: 'Требуется геолокация', locationMessage: 'Разрешение на геолокацию обязательно. Включите доступ к местоположению в браузере или настройках Telegram и перезапустите приложение.', accessDenied: 'Доступ запрещен', underageMessage: 'Приложение только для взрослых. Доступ к этому аккаунту заблокирован из-за возрастных ограничений.', completeProfile: 'Заполните профиль', profileWarning: 'Предупреждение: это нельзя изменить. Введённые здесь данные влияют на то, кого вы видите и с кем взаимодействуете.', dob: 'Дата рождения:', imA: 'Я', seeking: 'ищу', man: 'мужчину', woman: 'женщину', nonBinary: 'небинарную', men: 'мужчин', women: 'женщин', everyone: 'всех', height: 'Рост:', selectHeight: 'Выберите рост', weight: 'Вес:', selectWeight: 'Выберите вес', tapToChange: 'нажмите, чтобы изменить:', status: 'Статус:', justBrowsing: 'Просто смотрю', lookingChatCam: 'Хочу общаться онлайн/по камере', lookingToMeet: 'Хочу встретиться', saveProfile: 'Сохранить', whosNearby: 'Рядом', filter: 'Фильтр', refresh: 'Обновить', grid: 'Сетка', chat: 'Чат', map: 'Карта', wallet: 'Кошелек', filterUsers: 'Фильтры', ageRange: 'Возраст', preferenceMatcher: 'Подбор по предпочтениям', rolePreference: 'Роль', safetyPreference: 'Безопасность', playstylePreference: 'Стиль', groupSize: 'Размер группы', ageHidden: 'Возраст скрыт', ageShown: 'Возраст виден', expires: 'Истекает:', sendMessage: 'Сообщение', iGotStuff: 'У меня есть стафф', unlockPreferencePrompt: 'Изменить профиль за 1000 Stars?', invisiblePrompt: 'Невидимка за 3000 Stars?', hideAgePrompt: 'Скрыть возраст за 1000 Stars?', filterSubPrompt: 'Требуется подписка на фильтры.', paymentCancelled: 'Оплата отменена.', errorSaving: 'Ошибка:', fillAll: 'Заполните все поля.', 'Versatile': 'Универсал (Vers)', 'Top': 'Актив (Top)', 'Bottom': 'Пассив (Btm)', 'Side': 'Без пенетрации (Side)', 'VT': 'Универсал/Актив (VT)', 'VB': 'Универсал/Пассив (VB)', 'Safe': 'С резинкой (Safe)', 'Raw': 'Без резинки (Raw)', 'Clean': 'Без наркотиков', 'Party': 'Химсекс (Party)', 'Party✓': 'Party✓', '1on1_setup': '1 на 1 (только)', 'group_setup': 'группа (только)', 'DoesntMatter_setup': 'Неважно', '1on1': '1 на 1', 'group': 'группа', 'DoesntMatter': 'Неважно', 'Host': 'Принимаю (Host)', 'Travel': 'Приеду (Travel)', 'Off': 'Выкл', 'Anywhere': 'Везде', 'Role': 'Роль', 'Safety': 'Безопасность', 'Playstyle': 'Стиль', 'How Many': 'Сколько', 'Where': 'Где', you: 'Вы', away: 'от вас', online: 'Онлайн', offline: 'Офлайн', mAgo: '{n} мин назад', hAgo: '{n} ч назад', dAgo: '{n} дн назад', m2m: 'М+М (M2M)', admin: 'Админ', unsubscribed: 'Без подписки', subscribedUntil: 'Подписка до {d}', expired: 'Истекла', privateNote: 'Личная заметка', notePlaceholder: 'Личная заметка (макс. 100 симв.)', gamesApps: 'Игры и приложения', selectedUser: 'Выбран пользователь: {n}', resetFailed: 'Ошибка сброса.', vip: 'VIP', vipUnlimited: 'VIP · ∞', adminMenu: 'Меню админа', adminVipList: 'Список админ / VIP', owner: 'Владелец', addRole: 'Добавить', removeRole: 'Удалить', roleUsernamePlaceholder: 'имя пользователя (без @)', roleUpdateFailed: 'Ошибка обновления.', ownerImmutable: 'Роль владельца изменить нельзя.', noRolesYet: 'Пока нет админов или VIP.', close: 'Закрыть', period_1w: '1 неделя', period_1mo: '1 месяц', period_1y: '1 год', roleTypeLabel: 'Тип', vipDurationLabel: 'Срок', noExpiry: 'Без срока', vipNoExpiry: 'Без срока', vipExpires: 'Истекает', vipExpired: 'Истёк'
  }
};

type VipRoleDuration = '1_day' | '1_week' | '1_month' | '1_year' | 'none';
type VipGrantNotice = { id: string; expiresAt: string | null };
type GiftCampaign={id:string;kind:string;amount:number;durationDays:number;expiresAt:string};
type RewardNotice = {
  profileUpdateOfferAt: string | null;
  vipGrants: VipGrantNotice[];
  giftCampaigns: GiftCampaign[];
};

function parseRewardNotice(value: unknown): RewardNotice | null {
  if (!value || typeof value !== 'object') return null;
  const notice = value as Record<string, unknown>;
  const profileUpdateOfferAt =
    typeof notice.profileUpdateOfferAt === 'string' &&
    Number.isFinite(Date.parse(notice.profileUpdateOfferAt))
      ? notice.profileUpdateOfferAt
      : null;
  const vipGrants = Array.isArray(notice.vipGrants)
    ? notice.vipGrants.filter((grant): grant is VipGrantNotice => {
        if (!grant || typeof grant !== 'object') return false;
        const item = grant as Record<string, unknown>;
        return typeof item.id === 'string' && item.id.length > 0 &&
          (item.expiresAt === null ||
            (typeof item.expiresAt === 'string' && Number.isFinite(Date.parse(item.expiresAt))));
      }).map((grant) => ({
        id: grant.id,
        expiresAt: typeof grant.expiresAt === 'string' && Number.isFinite(Date.parse(grant.expiresAt))
          ? grant.expiresAt
          : null,
      }))
    : [];
  const giftCampaigns=Array.isArray(notice.giftCampaigns)?notice.giftCampaigns.filter((g:any)=>g&&typeof g.id==='string').map((g:any)=>({id:g.id,kind:String(g.kind),amount:Number(g.amount)||1,durationDays:Number(g.durationDays)||1,expiresAt:String(g.expiresAt||'')})):[];
  if (!profileUpdateOfferAt && !vipGrants.length && !giftCampaigns.length) return null;
  return { profileUpdateOfferAt, vipGrants, giftCampaigns };
}

const vipGrantCopy: Record<LangKey, {
  popupTitle: string;
  popupBody: string;
  popupConfirm: string;
  popupAckFailed: string;
  popupRetry: string;
  popupSaving: string;
  rewardProfileUpdate: string;
  rewardVipGrant: string;
  vipGrantUntil: string;
  vipGrantNoExpiry: string;
  popupBodyVip: string;
}> = {
  en: {
    popupTitle: 'Congratulations!',
    popupBody: 'You received these rewards:',
    rewardProfileUpdate: 'Free profile update',
    rewardVipGrant: 'VIP access',
    vipGrantUntil: 'until {d}',
    vipGrantNoExpiry: 'no expiry',
    popupBodyVip: 'An admin granted you VIP access:',
    popupConfirm: 'Confirm',
    popupAckFailed: 'Could not save your confirmation. Please try again.',
    popupRetry: 'Retry',
    popupSaving: 'Saving…',
  },
  'zh-CN': {
    popupTitle: '恭喜！',
    popupBody: '你获得了以下奖励：',
    rewardProfileUpdate: '免费更新个人资料',
    rewardVipGrant: 'VIP 权限',
    vipGrantUntil: '有效期至 {d}',
    vipGrantNoExpiry: '永不过期',
    popupBodyVip: '管理员已授予你 VIP 权限：',
    popupConfirm: '确认',
    popupAckFailed: '确认未能保存，请重试。',
    popupRetry: '重试',
    popupSaving: '保存中…',
  },
  'zh-TW': {
    popupTitle: '恭喜！',
    popupBody: '你獲得了以下獎勵：',
    rewardProfileUpdate: '免費更新個人資料',
    rewardVipGrant: 'VIP 權限',
    vipGrantUntil: '有效期至 {d}',
    vipGrantNoExpiry: '永不過期',
    popupBodyVip: '管理員已授予你 VIP 權限：',
    popupConfirm: '確認',
    popupAckFailed: '確認未能儲存，請重試。',
    popupRetry: '重試',
    popupSaving: '儲存中…',
  },
  ja: {
    popupTitle: 'おめでとうございます！',
    popupBody: '次の特典を受け取りました：',
    rewardProfileUpdate: '無料プロフィール更新',
    rewardVipGrant: 'VIP アクセス',
    vipGrantUntil: '{d} まで',
    vipGrantNoExpiry: '無期限',
    popupBodyVip: '管理者が VIP アクセスを付与しました：',
    popupConfirm: '確認',
    popupAckFailed: '確認を保存できませんでした。もう一度お試しください。',
    popupRetry: '再試行',
    popupSaving: '保存中…',
  },
  ko: {
    popupTitle: '축하합니다!',
    popupBody: '다음 보상을 받았습니다:',
    rewardProfileUpdate: '무료 프로필 업데이트',
    rewardVipGrant: 'VIP 이용 권한',
    vipGrantUntil: '{d}까지',
    vipGrantNoExpiry: '만료 없음',
    popupBodyVip: '관리자가 VIP 이용 권한을 부여했습니다:',
    popupConfirm: '확인',
    popupAckFailed: '확인을 저장하지 못했습니다. 다시 시도해 주세요.',
    popupRetry: '다시 시도',
    popupSaving: '저장 중…',
  },
  ru: {
    popupTitle: 'Поздравляем!',
    popupBody: 'Вы получили следующие награды:',
    rewardProfileUpdate: 'Бесплатное обновление профиля',
    rewardVipGrant: 'Доступ VIP',
    vipGrantUntil: 'до {d}',
    vipGrantNoExpiry: 'без срока',
    popupBodyVip: 'Администратор выдал вам доступ VIP:',
    popupConfirm: 'Подтвердить',
    popupAckFailed: 'Не удалось сохранить подтверждение. Повторите попытку.',
    popupRetry: 'Повторить',
    popupSaving: 'Сохранение…',
  },
};

export interface UserProfile {
  id: string;
  profile_update_offer_at?: string | null;
  profile_completion_skipped_after_reset?: boolean;
  name: string;
  username?: string;
  avatar: string;
  lat: number | null;
  lng: number | null;
  last_seen: string | null;
  gender?: string | null;
  seeking?: string | null;
  dob?: string | null;
  age?: number | null;
  zodiac?: string;
  height?: string | null;
  weight?: string | null;
  role_pref?: string | null;
  safety_pref?: string | null;
  playstyle_pref?: string | null;
  where_pref?: string | null;
  how_many_pref?: string | null;
  non_man_mode?: string | null;
  is_underage?: boolean;
  hide_age?: boolean;
  grid_visible?: boolean;
  map_visible?: boolean;
  distance?: number;
  hide_age_expiry?: string | null;
  invisible_expiry?: string | null;
  filter_sub_expiry?: string | null;
  vip_expiry?: string | null;
  interest_received?: boolean;
  interest_cooldown_until?: string | null;
  interest_state_known?: boolean;
  known_request_blocked?: boolean;
  known_request_state_known?: boolean;
  known_reviewed?: boolean;
  known_review_state_known?: boolean;
  karma?: number | null;
}

interface PendingKnownRequest {
  requestId: string;
  requester: {
    id: string;
    name: string;
    username: string;
    avatar: string;
  };
  status: 'pending' | 'awaiting_recommendation';
}

interface KnownSelfReviewPrompt {
  reviewId: string | null;
  target: {
    id: string;
    name: string;
    username: string;
    avatar: string;
  };
  status: 'confirming' | 'awaiting_recommendation';
}

function normalizePendingKnownSelfReview(value: unknown): KnownSelfReviewPrompt | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, any>;
  const subject = record.subject;
  if (
    typeof record.reviewId !== 'string' ||
    !/^[0-9a-f-]{36}$/i.test(record.reviewId) ||
    !subject ||
    typeof subject.id !== 'string' ||
    !/^tg_[1-9][0-9]{0,19}$/.test(subject.id) ||
    record.status !== 'awaiting_recommendation'
  ) {
    return null;
  }
  return {
    reviewId: record.reviewId,
    target: {
      id: subject.id,
      name: typeof subject.name === 'string' ? subject.name.slice(0, 80) : 'Anonymous',
      username: typeof subject.username === 'string' ? subject.username.slice(0, 32) : '',
      avatar: typeof subject.avatar === 'string' ? subject.avatar.slice(0, 2048) : '',
    },
    status: 'awaiting_recommendation',
  };
}

function toAdminProfileValues(profile: Partial<UserProfile>): ProfileCompletionValues {
  return {
    dob: typeof profile.dob === 'string' ? profile.dob.slice(0, 10) : '',
    gender: profile.gender || '',
    seeking: profile.seeking || '',
    height: profile.height || '',
    weight: profile.weight || '',
    rolePref: profile.role_pref || 'Versatile',
    safetyPref: profile.safety_pref || 'Safe',
    playstylePref: profile.playstyle_pref || 'Clean',
    howManyPref: profile.how_many_pref || 'DoesntMatter',
    wherePref: profile.where_pref || null,
    nonManMode: normalizeProfileStatus(profile.non_man_mode) || DEFAULT_PROFILE_STATUS,
  };
}

const ADMIN_EDIT_PROFILE_FIELD_MAP: Partial<Record<keyof ProfileCompletionValues, string>> = {
  dob: 'dob',
  height: 'height',
  weight: 'weight',
  rolePref: 'role_pref',
  safetyPref: 'safety_pref',
  playstylePref: 'playstyle_pref',
  wherePref: 'where_pref',
  howManyPref: 'how_many_pref',
  nonManMode: 'non_man_mode',
};

type ProfileCompletionMissingFields = {
  dob: boolean;
  gender: boolean;
  seeking: boolean;
  height: boolean;
  weight: boolean;
};

type AdminProfileActionCopy = {
  adminEditButton: string;
  adminEditTitle: (name: string) => string;
  adminEditDescription: string;
  adminEditSave: string;
  adminEditSaving: string;
  adminEditDone: string;
  adminEditFailed: string;
  giftSpinsButton: string;
  giftSpinsPrompt: string;
  giftSpinsDone: string;
  giftUpdateInfoButton: string;
  giftUpdateInfoDone: string;
};

const adminProfileActionCopy: Record<LangKey, AdminProfileActionCopy> = {
  en: {
    adminEditButton: 'Admin edit',
    adminEditTitle: (name) => `Admin edit: ${name || 'user'}`,
    adminEditDescription: 'Edit this user’s profile information. Gender and seeking stay unchanged; photo and saved location are not included.',
    adminEditSave: 'Save changes',
    adminEditSaving: 'Saving…',
    adminEditDone: 'Profile updated.',
    adminEditFailed: 'Could not update this profile.',
    giftUpdateInfoButton: 'Gift update info',
    giftUpdateInfoDone: 'Gifted to all users. Nothing was cleared; each user will see the edit-info screen, prefilled with their existing info, at next login.',
    giftSpinsButton: 'Gift tickets',
    giftSpinsPrompt: 'How many tickets per user (1-1000), and how many users? 0 users means everyone.',
    giftSpinsDone: '{n} users received the tickets. {skipped} accounts registered after the giveaway were skipped. Announced in the app and every linked chat.',
  },
  'zh-CN': {
    adminEditButton: '管理员编辑',
    adminEditTitle: (name) => `管理员编辑：${name || '用户'}`,
    adminEditDescription: '编辑此用户的资料信息。性别和寻找对象保持不变；不会更改照片和已保存的位置。',
    adminEditSave: '保存更改',
    adminEditSaving: '正在保存…',
    adminEditDone: '资料已更新。',
    adminEditFailed: '无法更新此资料。',
    giftUpdateInfoButton: '赠送资料更新',
    giftUpdateInfoDone: '已赠送给所有用户。未清除任何资料；每位用户下次登录时将看到预填现有资料的编辑页面。',
    giftSpinsButton: '赠送门票',
    giftSpinsPrompt: '每位用户赠送多少门票（1-1000），赠送给多少用户？0 表示全部。',
    giftSpinsDone: '已向 {n} 位用户赠送门票，另有 {skipped} 个在赠送之后注册的账号被排除。已在应用和所有关联聊天中公告。',
  },
  'zh-TW': {
    adminEditButton: '管理員編輯',
    adminEditTitle: (name) => `管理員編輯：${name || '用戶'}`,
    adminEditDescription: '編輯此用戶的資料。性別和尋找對象保持不變；不會更改照片和已儲存的位置。',
    adminEditSave: '儲存變更',
    adminEditSaving: '正在儲存…',
    adminEditDone: '資料已更新。',
    adminEditFailed: '無法更新此資料。',
    giftUpdateInfoButton: '贈送資料更新',
    giftUpdateInfoDone: '已贈送給所有使用者。未清除任何資料；每位使用者下次登入時將看到預填現有資料的編輯頁面。',
    giftSpinsButton: '贈送門票',
    giftSpinsPrompt: '每位使用者贈送多少門票（1-1000），贈送給多少使用者？0 表示全部。',
    giftSpinsDone: '已向 {n} 位使用者贈送門票，另有 {skipped} 個在贈送之後註冊的帳號被排除。已在應用程式和所有關聯聊天中公告。',
  },
  ja: {
    adminEditButton: '管理者編集',
    adminEditTitle: (name) => `管理者編集：${name || 'ユーザー'}`,
    adminEditDescription: 'このユーザーのプロフィールを編集します。性別と希望する相手は変更されず、写真と保存済みの位置情報も変更されません。',
    adminEditSave: '変更を保存',
    adminEditSaving: '保存中…',
    adminEditDone: 'プロフィールを更新しました。',
    adminEditFailed: 'プロフィールを更新できませんでした。',
    giftUpdateInfoButton: 'プロフィール更新を贈る',
    giftUpdateInfoDone: '全ユーザーに贈りました。何も消去されていません。次回ログイン時に、現在の情報が入力済みの編集画面が表示されます。',
    giftSpinsButton: 'チケットを贈る',
    giftSpinsPrompt: '1人あたり何枚（1〜1000）、何人に贈りますか？0 は全員です。',
    giftSpinsDone: '{n} 人にチケットを贈りました。{skipped} 件のアカウントは贈呈後に登録されたため除外されました。アプリとすべての連携チャットで告知しました。',
  },
  ko: {
    adminEditButton: '관리자 편집',
    adminEditTitle: (name) => `관리자 편집: ${name || '사용자'}`,
    adminEditDescription: '이 사용자의 프로필 정보를 편집합니다. 성별과 찾는 대상은 변경되지 않으며 사진과 저장된 위치도 수정하지 않습니다.',
    adminEditSave: '변경 사항 저장',
    adminEditSaving: '저장 중…',
    adminEditDone: '프로필이 업데이트되었습니다.',
    adminEditFailed: '프로필을 업데이트하지 못했습니다.',
    giftUpdateInfoButton: '프로필 업데이트 선물',
    giftUpdateInfoDone: '모든 사용자에게 선물했습니다. 아무것도 지워지지 않았으며, 다음 로그인 때 현재 정보가 채워진 편집 화면이 표시됩니다.',
    giftSpinsButton: '티켓 선물',
    giftSpinsPrompt: '1인당 몇 장(1-1000), 몇 명에게 선물할까요? 0이면 전원입니다.',
    giftSpinsDone: '{n}명에게 티켓을 선물했습니다. {skipped}개 계정은 선물 이후 가입해 제외되었습니다. 앱과 연결된 모든 채팅에 공지했습니다.',
  },
  ru: {
    adminEditButton: 'Редактировать профиль (админ)',
    adminEditTitle: (name) => `Редактирование администратором: ${name || 'пользователь'}`,
    adminEditDescription: 'Изменение данных профиля пользователя. Пол и предпочтение остаются без изменений; фото и сохранённое местоположение не затрагиваются.',
    adminEditSave: 'Сохранить изменения',
    adminEditSaving: 'Сохранение…',
    adminEditDone: 'Профиль обновлён.',
    adminEditFailed: 'Не удалось обновить профиль.',
    giftUpdateInfoButton: 'Подарить обновление профиля',
    giftUpdateInfoDone: 'Подарено всем пользователям. Ничего не удалено; при следующем входе откроется экран редактирования с существующими данными.',
    giftSpinsButton: 'Подарить билеты',
    giftSpinsPrompt: 'Сколько билетов на пользователя (1-1000) и скольким пользователям? 0 — всем.',
    giftSpinsDone: 'Билеты подарены {n} пользователям; {skipped} аккаунтов зарегистрировались после розыгрыша и были пропущены. Объявлено в приложении и во всех привязанных чатах.',
  },
};

const formatDistanceBigUnit = (meters?: number) => {
  if (meters === undefined || meters === null) return '0m';
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)}km`;
  }
  return `${meters}m`;
};

const formatTagText = (str: string) => {
  if (!str) return '';
  return str.replace(/\s*[(（][^)）]*[)）]/g, '').trim();
};

// Tag-match helpers: when viewing another user's card, a tag lights up only if
// it matches the viewer's own preference filter. "Versatile"/"Doesn't matter"
// (or Off/null) matches everything. Role matching is shared with the grid
// filter so a pill cannot dim on a profile the filter let through.
const tagMatchesRole = (filterVal: string | null, userRole: string | null) =>
  matchesRoleFilter(filterVal, userRole);
const tagMatchesSafety = (filterVal: string | null, userPref: string | null) => {
  if (!filterVal || filterVal === 'Off') return true;
  return filterVal === userPref;
};
// The playstyle pill lights from the viewer's own tag, not the filter
// value: the filter can be saved/reset independently of the viewer's own
// Party tag, which left matching Party/Party\u2713 pills dimmed.
const tagMatchesPlaystyle = (ownVal: string | null, userPref: string | null) => {
  return matchesOwnPlaystyleTag(ownVal, userPref);
};
const tagMatchesHowMany = (filterVal: string | null, userPref: string | null) => {
  return matchesHowManyFilter(filterVal, userPref);
};
const tagMatchesWhere = (filterVal: string | null, userWhere: string | null) => {
  if (!filterVal || filterVal === 'Off') return true;
  return filterVal === userWhere;
};

const calculateAge = (dobString?: string | null) => {
  if (!dobString) return null;
  const birthDate = new Date(dobString);
  // An unreadable date yields NaN and a future date yields a negative age;
  // both used to reach the age filter and the card, so reject them here.
  if (!Number.isFinite(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age >= 0 && age <= 120 ? age : null;
};

const getZodiacSignEmoji = (dobString?: string | null) => {
  if (!dobString) return '';
  try {
    const date = new Date(dobString);
    const month = date.getMonth() + 1;
    const day = date.getDate();
    if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return '♈';
    if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return '♉';
    if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return '♊';
    if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return '♋';
    if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return '♌';
    if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return '♍';
    if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return '♎';
    if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return '♏';
    if ((month === 11 && day >= 22) || (month === 12 && day <= 21)) return '♐';
    if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return '♑';
    if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return '♒';
    return '♓';
  } catch {
    return '';
  }
};

const formatLastSeenBigUnit = (isoString?: string | null) => {
  if (!isoString) return 'offline';
  const date = new Date(isoString);
  // Invalid dates used to render "dAgo:NaN"; a clock skew into the future now
  // reads as online rather than as a negative counter.
  if (!Number.isFinite(date.getTime())) return 'offline';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'online';
  if (diffMins < 60) return `mAgo:${diffMins}`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `hAgo:${diffHours}`;
  return `dAgo:${Math.floor(diffHours / 24)}`;
};

// Render a formatLastSeenBigUnit token with the current language
const renderLastSeenBigUnit = (token: string, t: (key: string) => string) => {
  if (token.startsWith('mAgo:')) return t('mAgo').replace('{n}', token.slice(5));
  if (token.startsWith('hAgo:')) return t('hAgo').replace('{n}', token.slice(5));
  if (token.startsWith('dAgo:')) return t('dAgo').replace('{n}', token.slice(5));
  return t(token);
};

const isOnlineWithin15Min = (isoString?: string | null) => {
  if (!isoString) return false;
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = diffMs / 60000;
    return diffMins <= 15 && diffMins >= 0;
  } catch {
    return false;
  }
};

export default function App({ config }: { config: AppRuntimeConfig }) {
  const initialEntry = resolveAppEntry(
    config,
    window.Telegram?.WebApp?.initDataUnsafe?.start_param,
    window.location.search,
  );
  const verifiedBotKeyRef = useRef<AppBotKey | null>(null);
  const [lang, setLang] = useState<LangKey>('en');
  const t = (key: string) =>
    translations[lang]?.[key] ||
    DAILY_SWIPE_COPY[lang]?.[key] ||
    translations['en'][key] ||
    DAILY_SWIPE_COPY.en[key] ||
    key;
  const howManyLabel = (value?: string | null) =>
    value === 'group' ? (HOW_MANY_GROUP_LABELS[lang] ?? 'Groups Only') : t(value || 'DoesntMatter');
  const [view, setView] = useState<'grid' | 'swipe' | 'map'>(() => getDefaultDiscoveryView(initialEntry.modules) || 'grid');
  const [hasOpenedMap, setHasOpenedMap] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
    const currentUserRef = useRef<UserProfile | null>(null);
  currentUserRef.current = currentUser;
  const currentUserId = currentUser?.id;
  const spinUserId = currentUserId;
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [location, setLocation] = useState<{ lat: number; lng: number }>({ lat: 22.3193, lng: 114.1694 });
  const [isReady, setIsReady] = useState<boolean>(false);
  const [startupError, setStartupError] = useState<string>('');
  const [pendingKnownRequest, setPendingKnownRequest] = useState<PendingKnownRequest | null>(null);
  const [knownSelfReview, setKnownSelfReview] = useState<KnownSelfReviewPrompt | null>(null);
  const [knownRequestCheckFailed, setKnownRequestCheckFailed] = useState(false);
  const [knownResponsePending, setKnownResponsePending] = useState(false);
  const [knownResponseError, setKnownResponseError] = useState('');
  const [knownSendingTo, setKnownSendingTo] = useState<string | null>(null);
  const [knownRequestFeedback, setKnownRequestFeedback] = useState<{
    profileId: string;
    status: 'sent' | 'failed';
  } | null>(null);
  const knownPromptDismissedIdRef = useRef<string | null>(null);
  const knownResponseLockRef = useRef(false);
  const knownPromptFocusRef = useRef<HTMLButtonElement | null>(null);
  const [showProfileSetup, setShowProfileSetup] = useState<boolean>(false);
  const [profileUpdateOfferAt, setProfileUpdateOfferAt] = useState<string | null>(null);
  const [profileUpdateOfferBusy, setProfileUpdateOfferBusy] = useState(false);
  const [profileUpdateOfferError, setProfileUpdateOfferError] = useState('');
  const [profileCompletionMissingFields, setProfileCompletionMissingFields] =
    useState<ProfileCompletionMissingFields>({
      dob: true,
      gender: true,
      seeking: true,
      height: true,
      weight: true,
    });
  const [isUnderageLocked, setIsUnderageLocked] = useState<boolean>(false);
  const [isLocationDenied, setIsLocationDenied] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [filterAccessNotice, setFilterAccessNotice] = useState<'ended' | 'restored' | ''>('');
  const [isFilterAccessRenewing, setIsFilterAccessRenewing] = useState<boolean>(false);
  const filterAccessPurchaseInProgressRef = useRef(false);
  const [pendingAccessRecheck, setPendingAccessRecheck] = useState<PendingAccessRecheck | null>(null);
  const [pendingAccessRecoveryAccountId, setPendingAccessRecoveryAccountId] = useState<string | null>(null);
  const [isPaymentRetryRunning, setIsPaymentRetryRunning] = useState(false);
  const pendingAccessRecheckRef = useRef<PendingAccessRecheck | null>(null);
  const pendingAccessRecoverySyncRef = useRef<Promise<void>>(Promise.resolve());
  const accessRecheckAttemptsRef = useRef<{ key: string; attempts: number }>({ key: '', attempts: 0 });
  const paidProfileVerificationInProgressRef = useRef(false);
  const applyOwnProfileRef = useRef<(profile: UserProfile) => void>(() => {});
  const workerPostRef = useRef<
    (path: string, body?: Record<string, unknown>) => Promise<any>
  >(async () => { throw new Error('Worker request handler is not initialized.'); });
  const fetchUsersDataRef = useRef<((includeMapCoordinates?: boolean) => Promise<UserProfile[] | null>) | null>(null);
  // One in-flight grid request at a time, keyed by whether it carries map
  // coordinates. Several paths (startup, a location fix, a visibility change,
  // a win, an expiry restore) can ask for a refresh in the same tick; before
  // this they each fired /api/nearby, so the same payload was fetched 2-4 times.
  const nearbyRequestRef = useRef<{ key: string; promise: Promise<UserProfile[] | null> } | null>(null);
  const lastMapProfileRefreshAtRef = useRef(0);
  const confirmPendingAccessRef = useRef<
    (marker: PendingAccessRecheck, profile: UserProfile) => boolean
  >(() => false);
  const loadFilterPrefsRef = useRef<(() => void) | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  // Admin-editable destinations (channel link, bottom-nav chat target, notify
  // channel). The Worker owns them; this state is only the current copy. Until
  // the first response arrives the entry's configured values are the defaults,
  // so the app always renders something usable.
  const [appDestinations, setAppDestinations] = useState<{
    channelUrl: string;
    chatUrl: string;
    notifyChannel: string;
  } | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<{
    channelUrl: string;
    chatUrl: string;
    notifyChannel: string;
  } | null>(null);
  const [settingsSaving, setSettingsSaving] = useState<boolean>(false);
  const [settingsError, setSettingsError] = useState<string>('');
  const [settingsNotice, setSettingsNotice] = useState<string>('');
  const [isVip, setIsVip] = useState<boolean>(false);
  const [isTelegramPremium, setIsTelegramPremium] = useState<boolean>(false);
  const [vipExpiry, setVipExpiry] = useState<string | null>(null);
  const previousFilterAccessRef = useRef<{ accountId: string | null; active: boolean }>({
    accountId: null,
    active: false,
  });
  const filterAccessNoticeEventRef = useRef<string | null>(null);
  const [uiClock, setUiClock] = useState<number>(Date.now());
  const [uiServerOffset] = useState<number>(0);
  const [globalVipUntil, setGlobalVipUntil] = useState<number>(0);
  const [filterSubUntil, setFilterSubUntil] = useState<number>(0);
  const filterSubUntilRef = useRef<number>(0);
  const {
    temporaryVipActive,
    globalVipActive,
    filterSubscriptionActive,
    paidUnlocked,
    filterAccessActive,
  } = getActiveAccessState({
    now: uiClock,
    isAdmin,
    isVipRole: isVip,
    vipExpiry,
    globalVipUntil,
    filterSubUntil,
  });
  const canUseHideNonMatching = hasFilterOptionAccess('hideNonMatching', {
    filterAccessActive,
    telegramPremium: isTelegramPremium,
  });
  // VIP (personal or global) unlocks every paid function, just like admin.
  const [roles, setRoles] = useState<{ username: string; role: string; expiresAt: string | null; active: boolean; expired: boolean }[]>([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [rolesLoadError, setRolesLoadError] = useState('');
  const [showAdminMenu, setShowAdminMenu] = useState<boolean>(false);
  // The gift-spins dialog's own state. Kept separate from the admin menu so
  // closing the menu does not silently discard a half-filled gift.
  const [showGiftSpinDialog, setShowGiftSpinDialog] = useState<boolean>(false);
  const [giftSpinAmount, setGiftSpinAmount] = useState<string>('3');
  // Recipient count, not an audience slice: 0 means everyone. No expiry state
  // exists any more, because tickets never expire.
  const [giftSpinRecipients, setGiftSpinRecipients] = useState<string>('0');
  const [giftSpinSaving, setGiftSpinSaving] = useState<boolean>(false);
  const [giftSpinError, setGiftSpinError] = useState<string>('');
  const [giftKind,setGiftKind]=useState<'tickets'|'vip'|'edit_profile'>('tickets');
  const [giftDuration,setGiftDuration]=useState<string>('7');
  const [giftVipDuration,setGiftVipDuration]=useState<string>('30');
  const [giftUsername,setGiftUsername]=useState<string>('');
  const [giftEvents,setGiftEvents]=useState<any[]>([]);
  // loaded when admin gift dialog opens (see buttons)
  const [adminEditTarget, setAdminEditTarget] = useState<UserProfile | null>(null);
  const [adminEditDraft, setAdminEditDraft] = useState<ProfileCompletionValues | null>(null);
  const [adminEditTouched, setAdminEditTouched] = useState<Set<keyof ProfileCompletionValues>>(
    () => new Set(),
  );
  const [adminEditLoading, setAdminEditLoading] = useState(false);
  const [adminEditSaving, setAdminEditSaving] = useState(false);
  const [adminEditError, setAdminEditError] = useState('');
  const adminProfileEditDialogRef = useRef<HTMLDivElement | null>(null);
  const adminEditSavingRef = useRef(false);
  const adminEditRequestRef = useRef(0);
  const adminEditTargetId = adminEditTarget?.id ?? null;
  const [showRolesModal, setShowRolesModal] = useState<boolean>(false);
  const [showBlockedModal, setShowBlockedModal] = useState<boolean>(false);
  const [blockedAccounts, setBlockedAccounts] = useState<{ id: string; name: string | null; username: string | null }[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(false);
  const [blockedError, setBlockedError] = useState('');
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [showSpinOddsModal, setShowSpinOddsModal] = useState<boolean>(false);
  const [spinOddsDraft, setSpinOddsDraft] = useState<string[]>(DEFAULT_SPIN_ODDS.map((o) => String(o.percent)));
  const [spinOddsSaving, setSpinOddsSaving] = useState(false);
  const [spinOddsError, setSpinOddsError] = useState('');
  const [spinOddsSaved, setSpinOddsSaved] = useState(false);
  const [newRoleDuration, setNewRoleDuration] = useState<VipRoleDuration>('none');
  const [rewardNotice, setRewardNotice] = useState<RewardNotice | null>(null);
  const [vipGrantAcknowledging, setVipGrantAcknowledging] = useState(false);
  const [vipGrantAcknowledgementError, setVipGrantAcknowledgementError] = useState('');
  const vipGrantAcknowledgementLockRef = useRef(false);
  const [showPaymentReview, setShowPaymentReview] = useState(false);
  const [paymentRecords, setPaymentRecords] = useState<PaymentRecord[]>([]);
  const [paymentsHasMore, setPaymentsHasMore] = useState(false);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsError, setPaymentsError] = useState('');
  const [paymentsSearch, setPaymentsSearch] = useState('');
  const [passLookupSearch, setPassLookupSearch] = useState('');
  const [passLookupSearchBy, setPassLookupSearchBy] =
    useState<PassPaymentSearchBy>('telegram_id');
  const [passLookupLoading, setPassLookupLoading] = useState(false);
  const [passLookupError, setPassLookupError] = useState('');
  const [passLookupResult, setPassLookupResult] = useState<PassPaymentLookup | null>(null);
  const passPaymentLookupRequestRef = useRef(0);
  const paymentReviewRequestRef = useRef(0);
  useEffect(() => {
    if (!adminEditTargetId) return;
    if (!isAdmin) {
      adminEditRequestRef.current += 1;
      setAdminEditTarget(null);
      setAdminEditDraft(null);
      setAdminEditTouched(new Set());
      return;
    }

    const dialog = adminProfileEditDialogRef.current;
    if (!dialog) return;

    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const focusableSelector =
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusableElements = () =>
      Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector));
    focusableElements()[0]?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (adminEditSavingRef.current) return;
        event.preventDefault();
        adminEditRequestRef.current += 1;
        setAdminEditTarget(null);
        setAdminEditDraft(null);
        setAdminEditTouched(new Set());
        setAdminEditError('');
        return;
      }
      if (event.key !== 'Tab') return;

      const focusables = focusableElements();
      const first = focusables[0];
      const last = focusables.at(-1);
      if (!first || !last) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [adminEditTargetId, isAdmin]);

  // One reset path for the admin payment review. The account-switch effect and
  // the dialog's close handler used to carry identical 21-line copies, so any
  // field added to one was silently missed in the other. The request counters
  // are bumped here so an in-flight response can never land on a fresh screen.
  const resetPaymentReviewState = () => {
    paymentReviewRequestRef.current += 1;
    passPaymentLookupRequestRef.current += 1;
    setShowPaymentReview(false);
    setPaymentRecords([]);
    setPaymentsHasMore(false);
    setPaymentsLoading(false);
    setPaymentsError('');
    setPaymentsSearch('');
    setPassLookupSearch('');
    setPassLookupSearchBy('telegram_id');
    setPassLookupLoading(false);
    setPassLookupError('');
    setPassLookupResult(null);
  };
  const resetPaymentReviewStateRef = useRef(resetPaymentReviewState);

  useEffect(() => {
    resetPaymentReviewStateRef.current();
  }, [currentUser?.id, isAdmin]);
  const [showFlyingPriceEditor, setShowFlyingPriceEditor] = useState<boolean>(false);
  const [flyingPriceDraft, setFlyingPriceDraft] = useState<string>('0');
  const [savingFlyingPrice, setSavingFlyingPrice] = useState<boolean>(false);
  const [flyingMessagePrice, setFlyingMessagePrice] = useState<number>(0);
  const [showMapPartyPriceEditor, setShowMapPartyPriceEditor] = useState<boolean>(false);
  const [mapPartyPriceDraft, setMapPartyPriceDraft] = useState<string>('0');
  const [savingMapPartyPrice, setSavingMapPartyPrice] = useState<boolean>(false);
  const [mapPartyPostPrice, setMapPartyPostPrice] = useState<number>(0);
  const effectiveFlyingMessagePrice = paidUnlocked ? 0 : flyingMessagePrice;
  const [flyingMessageText, setFlyingMessageText] = useState<string>('');
  const [flyingMessages, setFlyingMessages] = useState<FlyingMessage[]>([]);
  const [spinState, setSpinState] = useState<SpinState | null>(null);
  const [spinBusy, setSpinBusy] = useState<boolean>(false);
  const [spinNotice, setSpinNotice] = useState<string>('');
  const [spinResult, setSpinResult] = useState<SpinResult | null>(null);
  const refreshSpinStateRef = useRef<(() => Promise<SpinState>) | null>(null);
  const [flyingMessageNoticeState, setFlyingMessageNoticeState] =
    useState<FlyingMessageNoticeState>(() => createFlyingMessageNotice());
  const flyingMessageNotice = flyingMessageNoticeState.message;
  const showFlyingMessageNotice = (message: string, persistent = false) => {
    setFlyingMessageNoticeState((current) =>
      getFlyingMessageNoticeAfterMessage(current, message, persistent),
    );
  };
  const dismissFlyingMessageNotice = () => {
    setFlyingMessageNoticeState(getFlyingMessageNoticeAfterDismissal());
  };
  const [sendingFlyingMessage, setSendingFlyingMessage] = useState<boolean>(false);
  const [flyingCooldownUntil, setFlyingCooldownUntil] = useState<number>(0);
  const [cooldownClock, setCooldownClock] = useState<number>(Date.now());
  const [newRoleUsername, setNewRoleUsername] = useState<string>('');
  const [newRole, setNewRole] = useState<'admin' | 'vip'>('vip');
  const [showStuffBubble, setShowStuffBubble] = useState<boolean>(false);
  const [isWalletConnected, setIsWalletConnected] = useState(false);
  const [gramPayer, setGramPayer] = useState<GramPayer | null>(null);
  // The status bar's Gram figure: the connected wallet's live TON balance, read
  // from the public TonAPI account endpoint. null means "not connected" or "not
  // known yet", and the bar shows a dash rather than a wrong number.
  const [walletGramBalance, setWalletGramBalance] = useState<string | null>(null);
  const [gramReceivingWallet, setGramReceivingWallet] = useState('');
  const [walletModuleLoaded, setWalletModuleLoaded] = useState<boolean>(false);
  const [walletModuleFailed, setWalletModuleFailed] = useState<boolean>(false);
  const [walletActionRequest, setWalletActionRequest] = useState(0);
  useEffect(() => { filterSubUntilRef.current = filterSubUntil; }, [filterSubUntil]);
  useEffect(() => {
    if (!isReady || walletModuleLoaded || walletModuleFailed) return;
    const timeout = window.setTimeout(() => setWalletModuleLoaded(true), 1800);
    return () => window.clearTimeout(timeout);
  }, [isReady, walletModuleLoaded, walletModuleFailed]);

  const handleWalletClick = () => {
    // Tapping Wallet retries a module that failed earlier; without this the
    // feature would stay dead for the rest of the session.
    if (walletModuleFailed) setWalletModuleFailed(false);
    setWalletModuleLoaded(true);
    setWalletActionRequest((request) => request + 1);
  };

  // The status bar shows the connected wallet's live Gram balance. TonAPI's
  // account endpoint is public and CORS-enabled for this origin, and it answers
  // in nanoton. Any failure just clears the figure: a dash is honest, a stale
  // or invented balance is not.
  const walletAddress = gramPayer?.address || '';
  useEffect(() => {
    if (!walletAddress) {
      setWalletGramBalance(null);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(
          `https://tonapi.io/v2/accounts/${encodeURIComponent(walletAddress)}`,
        );
        if (!response.ok) return;
        const nanoton = readTonapiBalance(await response.json());
        if (active) setWalletGramBalance(formatGramBalance(nanoton));
      } catch {
        // Keep the last known balance; the next refresh retries.
      }
    };
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [walletAddress]);

  const [showFilterDropdown, setShowFilterDropdown] = useState<boolean>(false);
  const [showScreenHelp, setShowScreenHelp] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [hideNonMatchingUsers, setHideNonMatchingUsers] = useState<boolean>(false);
  const [filterAgeOn, setFilterAgeOn] = useState<boolean>(false);
  const [filterAgeMin, setFilterAgeMin] = useState<number>(18);
  const [filterAgeMax, setFilterAgeMax] = useState<number>(60);
  const [filterHeightOn, setFilterHeightOn] = useState<boolean>(false);
  const [filterHeightMin, setFilterHeightMin] = useState<number>(140);
  const [filterHeightMax, setFilterHeightMax] = useState<number>(200);
  const [filterGenderVals, setFilterGenderVals] = useState<GenderFilterValue[]>([]);
  const vipEntitlementActive = isVip || temporaryVipActive || globalVipActive;
  // The status bar's right-hand badge: what this account can do, not what it is
  // called. Admin reads as VIP, because admin unlocks exactly the VIP set.
  const statusTier = resolveStatusTier({
    isAdmin,
    isVip,
    temporaryVipActive,
    globalVipActive,
    paidUnlocked,
    filterSubscriptionActive,
  });
  const [filterPrefMatcherOn, setFilterPrefMatcherOn] = useState<boolean>(true);
  const [selectedProfile, setSelectedProfile] = useState<UserProfile | null>(null);
  const [interestSendingTo, setInterestSendingTo] = useState<string | null>(null);
  const [interestFeedback, setInterestFeedback] = useState<{
    profileId: string;
    state: 'sent' | 'cooldown' | 'unavailable' | 'failed';
  } | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [showNoteBox, setShowNoteBox] = useState<boolean>(false);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [showProfileEditModal, setShowProfileEditModal] = useState<boolean>(false);
  const [isGamesMenuOpen, setIsGamesMenuOpen] = useState<boolean>(false);
  const [entryId, setEntryId] = useState<AppEntryId>(() => initialEntry.id);
  const entry = config.entries[entryId];
  const hkmoMenOnlyFilterLocked = isHkmoDateMenOnlyFilterLocked(
    entry.profileMode,
    vipEntitlementActive,
  );
  const effectiveFilterGenderVals = getEffectiveGenderFilterValues(
    filterGenderVals,
    entry.profileMode,
    vipEntitlementActive,
  );
  const gridFilterEnabled = entry.modules.gridFilter;
  const mapModuleEnabled = entry.modules.map;
  const starWheelEnabled = entry.modules.starWheel;
  const flyingMessageEnabled = entry.modules.flyingMessage;
  useEffect(() => {
    const defaultView = getDefaultDiscoveryView(entry.modules);
    setView(defaultView || 'grid');
    if (defaultView === 'map') setHasOpenedMap(true);
    setShowFilterDropdown(false);
    setShowScreenHelp(false);
    setIsGamesMenuOpen(false);
    if (!flyingMessageEnabled) setShowFlyingPriceEditor(false);
  }, [entry.id, entry.modules, gridFilterEnabled, mapModuleEnabled, flyingMessageEnabled]);
  const [dob, setDob] = useState<string>('');
  const [gender, setGender] = useState<string>('man');
  const [seeking, setSeeking] = useState<string>('women');
  const [height, setHeight] = useState<string>('');
  const [weight, setWeight] = useState<string>('');
  const [rolePref, setRolePref] = useState<string>('Versatile');
  const [safetyPref, setSafetyPref] = useState<string>('Safe');
  const [playstylePref, setPlaystylePref] = useState<string>('Clean');
  const [howManyPref, setHowManyPref] = useState<string>('DoesntMatter');
  const [wherePref, setWherePref] = useState<string | null>(null);
  const [nonManMode, setNonManMode] = useState<string>(DEFAULT_PROFILE_STATUS);
  const [hideAge, setHideAge] = useState<boolean>(false);
  const [hideAgeExpiry, setHideAgeExpiry] = useState<string | null>(null);
  const [hideAgeNotice, setHideAgeNotice] = useState<'ended' | 'active' | ''>('');
  const [isHideAgeRenewing, setIsHideAgeRenewing] = useState<boolean>(false);
  const hideAgePurchaseInProgressRef = useRef(false);
  const hideAgeSyncTargetRef = useRef<number>(0);
  const [invisibleExpiry, setInvisibleExpiry] = useState<string | null>(null);
  const [invisibleNotice, setInvisibleNotice] = useState<'ended' | 'active' | ''>('');
  const [isInvisibleRenewing, setIsInvisibleRenewing] = useState<boolean>(false);
  const invisiblePurchaseInProgressRef = useRef(false);
  const [gridVisible, setGridVisible] = useState<boolean>(true);
  const [mapVisible, setMapVisible] = useState<boolean>(false);
  const [filterRoleVal, setFilterRoleVal] = useState<string | null>(null);
  const [filterSafetyVal, setFilterSafetyVal] = useState<string | null>(null);
  const [filterPlaystyleVal, setFilterPlaystyleVal] = useState<string | null>(null);
  const [filterHowManyVal, setFilterHowManyVal] = useState<string>(DEFAULT_HOW_MANY_FILTER);
  const [filterWhereVal, setFilterWhereVal] = useState<string | null>(null);
  const [filterStatusVal, setFilterStatusVal] = useState<string | null>(null);

  const filterRoleCycleOptions = FILTER_CYCLE_OPTIONS.role;
  const filterSafetyCycleOptions = FILTER_CYCLE_OPTIONS.safety;
  const filterPlaystyleCycleOptions = FILTER_CYCLE_OPTIONS.playstyle;
  const filterWhereCycleOptions = FILTER_CYCLE_OPTIONS.where;

  const cycleNext = (current: string, options: readonly string[]) => {
    const idx = options.indexOf(current);
    if (idx === -1 || idx === options.length - 1) return options[0];
    return options[idx + 1];
  };
  const cycleWhere = (current: string | null, options: readonly (string | null)[]) => {
    const idx = options.indexOf(current);
    if (idx === -1 || idx === options.length - 1) return options[0];
    return options[idx + 1];
  };

  const heightOptions = buildProfileHeightOptions(height);
  const weightOptions = buildProfileWeightOptions();

  const getActiveBotKey = () => {
    if (verifiedBotKeyRef.current) return verifiedBotKeyRef.current;
    const startParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param;
    return resolveAppEntry(config, startParam || config.defaultStartParam, window.location.search).botKey;
  };

  const workerPost = async (path: string, body: Record<string, unknown> = {}) => {
    const initData = window.Telegram?.WebApp?.initData || '';
    if (!initData) throw new Error('Open Who’s Nearby from Telegram to continue.');
    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      WORKER_REQUEST_TIMEOUT_MS,
    );
    try {
      const response = await fetch(`${PAYMENT_WORKER_URL}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, initData, bot: getActiveBotKey() }),
        signal: controller.signal,
      });
      let result: any = {};
      try { result = await response.json(); } catch {}
      if (!response.ok) {
        const error = new Error(result.error || `Request failed (${response.status})`) as Error & {
          retryAfter?: number;
          status?: number;
          upstreamStatus?: number;
          notificationStatus?: string;
        };
        error.status = response.status;
        if (typeof result.notificationStatus === 'string') {
          error.notificationStatus = result.notificationStatus;
        }
        const upstreamStatus = Number(result.upstreamStatus);
        if (Number.isInteger(upstreamStatus) && upstreamStatus >= 400) error.upstreamStatus = upstreamStatus;
        const retryAfter = Number(result.retryAfter || response.headers.get('retry-after'));
        if (Number.isFinite(retryAfter) && retryAfter > 0) error.retryAfter = retryAfter;
        throw error;
      }
      return result;
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error('The server took too long to respond. Check your connection and try again.');
      }
      throw error;
    } finally {
      window.clearTimeout(timeoutId);
    }
  };
  workerPostRef.current = workerPost;

  const refreshPendingKnownRequest = async () => {
    try {
      const reviewResult = await workerPostRef.current('/api/known/review/pending');
      if (!reviewResult || !Object.hasOwn(reviewResult, 'pending')) {
        throw new Error('Pending Known self-review response was invalid.');
      }
      const pendingReview = reviewResult.pending === null
        ? null
        : normalizePendingKnownSelfReview(reviewResult.pending);
      if (reviewResult.pending !== null && !pendingReview) {
        throw new Error('Pending Known self-review was invalid.');
      }
      setPendingKnownRequest(null);
      setKnownSelfReview((current) => {
        if (pendingReview) return pendingReview;
        return current?.status === 'awaiting_recommendation' ? null : current;
      });
      setKnownRequestCheckFailed(false);
      setKnownResponseError('');
      return true;
    } catch {
      setKnownRequestCheckFailed(true);
      return false;
    }
  };

  const enqueuePendingAccessRecoverySync = (operation: () => Promise<unknown>) => {
    const next = pendingAccessRecoverySyncRef.current.then(
      async () => { await operation(); },
      async () => { await operation(); },
    );
    pendingAccessRecoverySyncRef.current = next.catch(() => {});
    return next;
  };

  const queuePendingAccessRecoverySave = (marker: PendingAccessRecheck) =>
    enqueuePendingAccessRecoverySync(() =>
      workerPostRef.current('/api/access-recovery/save', { marker }),
    ).catch((error) => {
      console.warn('Pending payment recovery could not be saved to the Worker.', error);
    });

  const persistPendingAccessRecheck = async (
    input: Parameters<typeof createPendingAccessRecheck>[0],
  ): Promise<PendingAccessRecheck | null> => {
    const marker = createPendingAccessRecheck(input);
    if (!marker) return null;
    try { savePendingAccessRecheck(localStorage, marker); } catch {}
    pendingAccessRecheckRef.current = marker;
    setPendingAccessRecheck(marker);
    await queuePendingAccessRecoverySave(marker);
    return marker;
  };

  const clearPendingAccessRecheck = (expected?: PendingAccessRecheck | null) => {
    if (!expected) return;
    let stored: PendingAccessRecheck | null = null;
    try { stored = loadPendingAccessRecheck(localStorage, null); } catch {}
    if (stored && (
      stored.accountId !== expected.accountId ||
      stored.entitlement !== expected.entitlement ||
      stored.startedAt !== expected.startedAt
    )) return;
    try { clearPendingAccessRecheckStorage(localStorage, expected); } catch {}
    void enqueuePendingAccessRecoverySync(() =>
      workerPostRef.current('/api/access-recovery/clear', { marker: expected }),
    ).catch((error) => {
      console.warn('Pending payment recovery could not be cleared from the Worker.', error);
    });
    setPendingAccessRecheck((current) => {
      if (current &&
          (current.accountId !== expected.accountId || current.startedAt !== expected.startedAt)) {
        return current;
      }
      if (pendingAccessRecheckRef.current?.accountId === expected.accountId &&
          pendingAccessRecheckRef.current?.startedAt === expected.startedAt) {
        pendingAccessRecheckRef.current = null;
      }
      return null;
    });
  };

  const hasPendingPaymentVerification = (
    accountId = currentUserRef.current?.id,
  ) => {
    if (typeof accountId !== 'string' || !accountId.trim()) return false;
    if (pendingAccessRecoveryAccountId !== accountId) return true;
    const now = Date.now();
    let stored: PendingAccessRecheck | null = null;
    try { stored = loadPendingAccessRecheck(localStorage, accountId, now); } catch {}
    const inMemory = pendingAccessRecheckRef.current;
    return hasUnresolvedPaidPurchase(stored, now) ||
      (inMemory?.accountId === accountId && hasUnresolvedPaidPurchase(inMemory, now));
  };

  const formatAdminFailure = (error: unknown, fallback: string) => {
    if (!(error instanceof Error)) return fallback;
    const details = error as Error & { status?: number; upstreamStatus?: number };
    const parts = [
      details.status ? `HTTP ${details.status}` : '',
      details.upstreamStatus ? `database ${details.upstreamStatus}` : '',
      error.message,
    ].filter(Boolean);
    return parts.length ? `${fallback} (${parts.join(' · ')})` : fallback;
  };

  const mergeFlyingMessages = (incoming: FlyingMessage[]) => {
    const cutoff = Date.now() - 10_000;
    setFlyingMessages((current) => {
      const combined = new Map<string, FlyingMessage>();
      for (const message of current) {
        if (Date.parse(message.created_at) >= cutoff) combined.set(message.id, message);
      }
      for (const message of incoming) {
        if (
          message &&
          typeof message.id === 'string' &&
          typeof message.text === 'string' &&
          typeof message.created_at === 'string' &&
          Date.parse(message.created_at) >= cutoff
        ) {
          combined.set(message.id, message);
        }
      }
      return [...combined.values()].slice(-24);
    });
  };

  // The wheel's state is the caller's own balance plus the published odds, so
  // one authenticated call refreshes everything the screen shows.
  const refreshSpinState = async () => {
    const value = await workerPost('/api/spin/state');
    const state = value as SpinState;
    setSpinState(state);
    return state;
  };
  refreshSpinStateRef.current = refreshSpinState;

  useEffect(() => {
    if (!isReady || !spinUserId || !flyingMessageEnabled) return;
    let active = true;
    let polling = false;
    const pollMessages = async () => {
      if (!active || polling) return;
      polling = true;
      try {
        const feed = await workerPostRef.current('/api/messages/feed');
        if (!active) return;
        if (Number.isSafeInteger(feed.starsPrice) && feed.starsPrice >= 0) {
          setFlyingMessagePrice(feed.starsPrice);
        }
        if (Array.isArray(feed.messages)) mergeFlyingMessages(feed.messages as FlyingMessage[]);
      } catch {
        // Keep the last animation state; the next poll retries automatically.
      } finally {
        polling = false;
      }
    };
    void pollMessages();
    const timer = window.setInterval(() => {
      // Flying messages only animate on a visible screen, so a hidden app has
      // nothing to poll for. Every other timer in this app already guards this
      // way; without it a backgrounded mini app kept 1,800 requests/hour going.
      if (document.visibilityState !== 'visible') return;
      void pollMessages();
      // 5s instead of 2s: the feed route only returns messages from the last
      // 12 seconds, so a tighter loop re-reads the same rows. This cuts the
      // steady-state request rate by 60% with no visible difference.
    }, 5000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void pollMessages();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isReady, spinUserId, entry.id, flyingMessageEnabled]);

  // The clock drives paid-entitlement expiry checks AND two on-screen second
  // counters (the interest and flying cooldowns).
  // Ticking every second when none of those is visible re-rendered this whole
  // screen for nothing, so the interval drops to 15s and only tightens to 1s
  // while something actually displays seconds.
  const secondsVisibleRef = useRef(false);
  const interestCooldownUntil = selectedProfile?.interest_cooldown_until
    ? Date.parse(selectedProfile.interest_cooldown_until)
    : NaN;
  const secondsVisible = Boolean(
    isGamesMenuOpen ||
    (Number.isFinite(interestCooldownUntil) && interestCooldownUntil > uiClock) ||
    (flyingCooldownUntil > uiClock),
  );
  secondsVisibleRef.current = secondsVisible;
  useEffect(() => {
    // Snap the clock forward the instant a counter appears so it never reads
    // stale for up to one coarse tick.
    if (secondsVisible) setUiClock(Date.now() + uiServerOffset);
  }, [secondsVisible, uiServerOffset]);
  useEffect(() => {
    let timer: number | undefined;
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'visible') {
          setUiClock(Date.now() + uiServerOffset);
        }
        schedule();
      }, secondsVisibleRef.current && document.visibilityState === 'visible' ? 1000 : 15_000);
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [uiServerOffset]);

  useEffect(() => {
    if (!isReady || !spinUserId) return;
    let active = true;
    let polling = false;
    const pollWheel = async () => {
      if (!active || polling) return;
      polling = true;
      try {
        // Balance and pending reward are independent reads; awaiting them in
        // series doubled the latency of every 30s poll for no reason. Each
        // keeps its own failure rule below.
        const [stateResult, rewardsResult] = await Promise.allSettled([
          workerPostRef.current('/api/spin/state'),
          workerPostRef.current('/api/rewards/pending'),
        ]);
        if (!active) return;
        if (stateResult.status === 'fulfilled') {
          setSpinState(stateResult.value as SpinState);
        }
        // Keep the last known balance on failure; the next interval retries.
        if (rewardsResult.status === 'fulfilled') {
          const notice = parseRewardNotice(rewardsResult.value?.rewardNotice);
          setRewardNotice(notice);
          setProfileUpdateOfferAt(notice?.profileUpdateOfferAt ?? null);
        }
        // Keep any notice already shown; the next poll retries the lookup.
      } finally {
        polling = false;
      }
    };
    void pollWheel();
    const timer = window.setInterval(() => void pollWheel(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isReady, spinUserId]);



  useEffect(() => {
    if (!flyingCooldownUntil) return;
    setCooldownClock(Date.now());
    const timer = window.setInterval(() => {
      const now = Date.now();
      setCooldownClock(now);
      if (now >= flyingCooldownUntil) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [flyingCooldownUntil]);

  useEffect(() => {
    if (!shouldAutoDismissFlyingMessageNotice(flyingMessageNoticeState)) return;
    const timer = window.setTimeout(
      () => setFlyingMessageNoticeState(getFlyingMessageNoticeAfterDismissal()),
      6000,
    );
    return () => window.clearTimeout(timer);
  }, [flyingMessageNoticeState]);

  useEffect(() => {
    if (!spinNotice) return;
    const timer = window.setTimeout(() => setSpinNotice(''), 6000);
    return () => window.clearTimeout(timer);
  }, [spinNotice]);

  useEffect(() => {
    if (!filterAccessNotice || isFilterAccessRenewing) return;
    const timer = window.setTimeout(() => setFilterAccessNotice(''), 6000);
    return () => window.clearTimeout(timer);
  }, [filterAccessNotice, isFilterAccessRenewing]);

  useEffect(() => {
    if (!hideAgeNotice || isHideAgeRenewing) return;
    const timer = window.setTimeout(() => setHideAgeNotice(''), 6000);
    return () => window.clearTimeout(timer);
  }, [hideAgeNotice, isHideAgeRenewing]);

  useEffect(() => {
    if (!invisibleNotice || isInvisibleRenewing) return;
    const timer = window.setTimeout(() => setInvisibleNotice(''), 6000);
    return () => window.clearTimeout(timer);
  }, [invisibleNotice, isInvisibleRenewing]);

  const applyDefaultFiltersFromPreferences = (pRole: string, pSafety: string, pPlaystyle: string) => {
    if (pRole === 'Top') setFilterRoleVal('Bottom');
    else if (pRole === 'Bottom') setFilterRoleVal('Top');
    else if (pRole === 'Side') setFilterRoleVal('Side');
    else setFilterRoleVal(null);
    setFilterSafetyVal(pSafety);
    if (pPlaystyle === 'Party' || pPlaystyle === 'Party✓') setFilterPlaystyleVal('Party');
    else setFilterPlaystyleVal('Clean');
  };

  const fetchUsersData = async (
    includeMapCoordinates = view === 'map',
  ): Promise<UserProfile[] | null> => {
    const requestKey = includeMapCoordinates ? 'map' : 'grid';
    const inFlight = nearbyRequestRef.current;
    if (inFlight && inFlight.key === requestKey) return inFlight.promise;
    const request = (async () => {
      try {
        const data = await workerPost('/api/nearby', { mapRequest: includeMapCoordinates });
      if (!Array.isArray(data)) throw new Error('Nearby search returned invalid data.');
      const processed: UserProfile[] = data.map((u: any) => ({
        id: u.id || 'unknown',
        name: u.name || (u.username ? '@' + u.username : 'Anonymous'),
        username: u.username || '',
        avatar: u.avatar || '',
        lat: typeof u.lat === 'number' ? u.lat : null,
        lng: typeof u.lng === 'number' ? u.lng : null,
        last_seen: u.last_seen || null,
        gender: u.gender || null,
        seeking: u.seeking || null,
        age: typeof u.age === 'number' ? u.age : null,
        zodiac: u.zodiac || '',
        height: u.height || null,
        weight: u.weight || null,
        role_pref: u.role_pref || null,
        safety_pref: u.safety_pref || null,
        playstyle_pref: u.playstyle_pref || null,
        where_pref: u.where_pref || null,
        how_many_pref: u.how_many_pref || null,
        non_man_mode: normalizeProfileStatus(u.non_man_mode),
        hide_age: u.hide_age || false,
        grid_visible: u.grid_visible ?? true,
        map_visible: u.map_visible ?? false,
        distance: typeof u.distance === 'number' ? u.distance : undefined,
        interest_received: u.interest_received === true,
        interest_cooldown_until: typeof u.interest_cooldown_until === 'string'
          ? u.interest_cooldown_until
          : null,
        interest_state_known: u.interest_state_known === true,
        known_request_blocked: u.known_request_blocked === true,
        known_request_state_known: u.known_request_state_known === true,
        known_reviewed: u.known_reviewed === true,
        known_review_state_known: u.known_review_state_known === true,
        karma: Number.isInteger(u.karma) ? u.karma : null,
      })).sort((a, b) => {
        if (a.id === currentUser?.id) return -1;
        if (b.id === currentUser?.id) return 1;
        return (a.distance || 0) - (b.distance || 0);
      });
      setUsers(processed);
      return processed;
    } catch (error) {
      console.error('Error fetching nearby users:', error);
      return null;
    }
    })();
    nearbyRequestRef.current = { key: requestKey, promise: request };
    try {
      return await request;
    } finally {
      if (nearbyRequestRef.current?.promise === request) nearbyRequestRef.current = null;
    }
  };
  fetchUsersDataRef.current = fetchUsersData;

  useEffect(() => {
    if (!currentUser?.id || !isReady || showProfileSetup || profileUpdateOfferAt) return;
    const refreshNearby = () => {
      if (document.visibilityState === 'visible') {
        void fetchUsersDataRef.current?.();
      }
    };
    const timer = window.setInterval(refreshNearby, NEARBY_REFRESH_INTERVAL_MS);
    document.addEventListener('visibilitychange', refreshNearby);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshNearby);
    };
  }, [currentUser?.id, isReady, showProfileSetup, profileUpdateOfferAt]);

  useEffect(() => {
    const initApp = async () => {
      try {
        if (window.Telegram?.WebApp) {
          window.Telegram.WebApp.ready?.();
          window.Telegram.WebApp.expand?.();
        }
        let tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
        let startParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param ||
          config.defaultStartParam || '';
        if (!tgUser) {
          await new Promise((res) => setTimeout(res, 300));
          tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
          startParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param || startParam ||
            config.defaultStartParam || '';
        }
        const activeEntry = resolveAppEntry(config, startParam, window.location.search);
        setEntryId(activeEntry.id);
        const tgLangCode = (tgUser?.language_code || navigator.language || 'en').toLowerCase();
        setLang(readStoredLang() ?? resolveTelegramLang(tgLangCode));
        if (!window.Telegram?.WebApp?.initData) throw new Error('Open Who’s Nearby from Telegram to continue.');
        const authResponse = await workerPost('/api/auth');
        setIsTelegramPremium(authResponse.telegramPremium === true);
        if (authResponse.bot !== activeEntry.botKey) {
          throw new Error('This app entry is not registered with its backend bot.');
        }
        verifiedBotKeyRef.current = activeEntry.botKey;
        await refreshPendingKnownRequest();
        const existingProfile: any = authResponse.profile;
        if (!existingProfile?.id) throw new Error('Your profile could not be loaded.');
        const userUsername = existingProfile.username || tgUser?.username || '';
        // Fetch the managed role list only when an admin opens its manager.
        setRoles([]);
        // The Worker reads this server-side so no Supabase credential is sent to the browser.
        const globalVipUntil = Number(authResponse.globalVipUntil);
        if (Number.isFinite(globalVipUntil)) setGlobalVipUntil(globalVipUntil);
        const pendingRewards = parseRewardNotice(authResponse.rewardNotice);
        setRewardNotice(pendingRewards);
        if (pendingRewards) setVipGrantAcknowledgementError('');
        if (authResponse.destinations && typeof authResponse.destinations === 'object') {
          const incoming = authResponse.destinations as Record<string, unknown>;
          const next = {
            channelUrl: typeof incoming.channelUrl === 'string' ? incoming.channelUrl : entry.chatUrl,
            chatUrl: typeof incoming.chatUrl === 'string' ? incoming.chatUrl : entry.chatUrl,
            notifyChannel: typeof incoming.notifyChannel === 'string' ? incoming.notifyChannel : '',
          };
          setAppDestinations(next);
          setSettingsDraft(next);
        }
        setIsAdmin(authResponse.role === 'admin');
        setIsVip(authResponse.role === 'vip');
        const userId = existingProfile.id;
        const userName = existingProfile.name || tgUser?.first_name || 'Anonymous';
        const userAvatar = existingProfile.avatar || '';
        const pendingProfileUpdateOfferAt =
          typeof existingProfile.profile_update_offer_at === 'string' &&
          Number.isFinite(Date.parse(existingProfile.profile_update_offer_at))
            ? existingProfile.profile_update_offer_at
            : null;
        if (existingProfile.is_underage) { setIsUnderageLocked(true); setIsReady(true); return; }
        const fix = await requestLocationAccess(navigator.geolocation);
        if (!fix) {
          setIsLocationDenied(true);
          return;
        }
        try {
          const locationSaveResult = await workerPost('/api/profile', {
            profile: { lat: fix.lat, lng: fix.lng },
          });
          if (!isLocationSaveConfirmed(locationSaveResult, fix)) {
            setIsLocationDenied(true);
            return;
          }
        } catch {
          setIsLocationDenied(true);
          return;
        }
        setLocation(fix);
        localStorage.setItem('whos_nearby_user_id', userId);
        const {
          gender: initialGender,
          seeking: initialSeeking,
        } = resolveInitialProfileIdentity(existingProfile, activeEntry);
        setGender(initialGender); setSeeking(initialSeeking);
        setProfileCompletionMissingFields({
          dob: !existingProfile?.dob,
          gender: !existingProfile?.gender,
          seeking: !existingProfile?.seeking,
          height: !existingProfile?.height,
          weight: !existingProfile?.weight,
        });
        const isManSeekingMan = initialGender === 'man' && initialSeeking === 'men';
        const isFullySetup = Boolean(
          existingProfile && existingProfile.dob && existingProfile.gender &&
          existingProfile.seeking && existingProfile.height && existingProfile.weight &&
          (!isManSeekingMan || (existingProfile.role_pref && existingProfile.safety_pref && existingProfile.playstyle_pref && existingProfile.how_many_pref && existingProfile.where_pref !== undefined))
        );
        const invisibilityPassExpired = isInvisibilityExpired(
          existingProfile?.grid_visible,
          existingProfile?.invisible_expiry,
        );
        const profileVipUntil = existingProfile?.vip_expiry
          ? Date.parse(existingProfile.vip_expiry)
          : 0;
        const initialPaidUnlocked = authResponse.role === 'admin' ||
          authResponse.role === 'vip' ||
          (Number.isFinite(profileVipUntil) && profileVipUntil > Date.now()) ||
          globalVipUntil > Date.now();
        if (invisibilityPassExpired && !initialPaidUnlocked) {
          setInvisibleNotice('ended');
        }
        let initialGridVisible = true;
        if (existingProfile) {
          setVipExpiry(existingProfile.vip_expiry || null);
          if (existingProfile.dob) setDob(existingProfile.dob);
          if (existingProfile.height) setHeight(existingProfile.height);
          if (existingProfile.weight) setWeight(existingProfile.weight);
          if (existingProfile.role_pref) setRolePref(existingProfile.role_pref);
          if (existingProfile.safety_pref) setSafetyPref(existingProfile.safety_pref);
          if (existingProfile.playstyle_pref) setPlaystylePref(existingProfile.playstyle_pref);
          if (existingProfile.how_many_pref) setHowManyPref(existingProfile.how_many_pref);
          if (existingProfile.where_pref !== undefined && existingProfile.where_pref !== null) setWherePref(existingProfile.where_pref);
          setNonManMode(normalizeProfileStatus(existingProfile.non_man_mode) || DEFAULT_PROFILE_STATUS);
          if (typeof existingProfile.hide_age === 'boolean') setHideAge(existingProfile.hide_age);
          if (existingProfile.hide_age_expiry) setHideAgeExpiry(existingProfile.hide_age_expiry);
          if (existingProfile.invisible_expiry) setInvisibleExpiry(invisibilityPassExpired ? null : existingProfile.invisible_expiry);
          if (existingProfile.filter_sub_expiry) {
            const ts = new Date(existingProfile.filter_sub_expiry).getTime();
            if (Number.isFinite(ts) && ts > Date.now()) {
              setFilterSubUntil(ts);
              filterSubUntilRef.current = ts;
            }
          }
          if (typeof existingProfile.grid_visible === 'boolean') {
            initialGridVisible = resolveGridVisibility(existingProfile.grid_visible, existingProfile.invisible_expiry);
            setGridVisible(initialGridVisible);
          }
          if (typeof existingProfile.map_visible === 'boolean') setMapVisible(existingProfile.map_visible);
          if (isManSeekingMan) {
            applyDefaultFiltersFromPreferences(
              existingProfile.role_pref || 'Versatile', existingProfile.safety_pref || 'Safe',
              existingProfile.playstyle_pref || 'Clean'
            );
          }
        }
        const currentLoc = fix;
        const myProfile: UserProfile = {
          id: userId,
          name: userName,
          username: userUsername,
          avatar: userAvatar,
          karma: Number.isInteger(existingProfile.karma) ? existingProfile.karma : null,
          lat: currentLoc.lat,
          lng: currentLoc.lng,
          last_seen: new Date().toISOString(),
          gender: initialGender,
          seeking: initialSeeking,
          dob: existingProfile.dob,
          height: existingProfile.height,
          weight: existingProfile.weight,
          role_pref: isManSeekingMan ? existingProfile.role_pref : null,
          safety_pref: isManSeekingMan ? existingProfile.safety_pref : null,
          playstyle_pref: isManSeekingMan ? existingProfile.playstyle_pref : null,
          where_pref: isManSeekingMan ? existingProfile.where_pref : null,
          how_many_pref: isManSeekingMan ? existingProfile.how_many_pref : null,
          non_man_mode: isManSeekingMan ? null : normalizeProfileStatus(existingProfile.non_man_mode),
          is_underage: false,
          hide_age: existingProfile.hide_age || false,
          grid_visible: initialGridVisible,
          map_visible: existingProfile.map_visible ?? false,
          hide_age_expiry: existingProfile.hide_age_expiry || null,
          invisible_expiry: invisibilityPassExpired ? null : existingProfile.invisible_expiry || null,
          vip_expiry: existingProfile.vip_expiry || null,
        };
        if (pendingProfileUpdateOfferAt) {
          setProfileUpdateOfferAt(pendingProfileUpdateOfferAt);
          setCurrentUser(myProfile);
        } else if (!isFullySetup) {
          setShowProfileSetup(true);
          setCurrentUser({ id: userId, name: userName, username: userUsername, avatar: userAvatar, karma: Number.isInteger(existingProfile.karma) ? existingProfile.karma : null, lat: null, lng: null, last_seen: null, gender: initialGender, seeking: initialSeeking, dob: null, height: null, weight: null, role_pref: null, safety_pref: null, playstyle_pref: null, where_pref: null, how_many_pref: null, non_man_mode: null, is_underage: false, hide_age: false, grid_visible: true, map_visible: false, hide_age_expiry: null, invisible_expiry: null, vip_expiry: existingProfile?.vip_expiry || null });
        } else {
          setCurrentUser(myProfile);
          // The existing profile is enough to show the app. Nearby results
          // and the saved location refresh can finish after the first render.
          void fetchUsersData();
           // Improve the location after the first screen is ready without delaying startup.
           navigator.geolocation.getCurrentPosition(
             (position) => {
               const preciseLocation = {
                 lat: position.coords.latitude,
                 lng: position.coords.longitude,
               };
               void workerPost('/api/profile', { profile: preciseLocation })
                 .then(() => {
                   setLocation(preciseLocation);
                   setCurrentUser((previous) => previous && previous.id === userId
                     ? { ...previous, ...preciseLocation }
                     : previous);
                   return fetchUsersData();
                 })
                 .catch((error) => console.warn('Could not update precise location:', error));
             },
             () => {},
             { enableHighAccuracy: true, timeout: 12000, maximumAge: 600000 }
           );
        }
      } catch (err) {
        console.error('Initialization error:', err);
        setStartupError(err instanceof Error ? err.message : 'Could not load your profile.');
      }
      finally { setIsReady(true); }
    };
    initApp();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount; deps are intentionally frozen at init
  }, []);

  useEffect(() => {
    if (!isReady || !currentUser?.id) return;
    let checking = false;
    const refresh = async () => {
      if (checking || knownResponseLockRef.current) return;
      checking = true;
      await refreshPendingKnownRequest();
      checking = false;
    };
    const timer = window.setInterval(() => {
      if (!pendingKnownRequest && !knownSelfReview && document.visibilityState === 'visible') void refresh();
    }, 15_000);
    const handleVisibility = () => {
      if (!pendingKnownRequest && !knownSelfReview && document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isReady, currentUser?.id, pendingKnownRequest, knownSelfReview]);

  useEffect(() => {
    if (pendingKnownRequest || knownSelfReview) knownPromptFocusRef.current?.focus();
  }, [pendingKnownRequest, knownSelfReview, knownRequestCheckFailed]);

  const handleRefresh = async () => {
    if (!currentUser) return;
    const lastRefreshKey = `last_refresh_${currentUser.id}`;
    const lastRefreshTime = Number(localStorage.getItem(lastRefreshKey) || 0);
    const now = Date.now();
    if (now - lastRefreshTime < 5 * 60 * 1000) return;
    // Record the throttle only after a successful fetch. Writing it first meant
    // one network error locked the refresh button out for five minutes, so a
    // user with an empty deck could not retry.
    const refreshed = await fetchUsersData();
    if (refreshed) localStorage.setItem(lastRefreshKey, now.toString());
  };

  const handleToggleFilterDropdown = () => setShowFilterDropdown(!showFilterDropdown);

  const handleToggleFilterItem = async (key: 'hideNonMatching' | 'age' | 'height' | 'prefMatcher') => {
    if (!hasFilterOptionAccess(key, {
      filterAccessActive,
      telegramPremium: isTelegramPremium,
    })) {
      const ok = await verifyFilterSubscription('filter_option');
      if (!ok) return;
    }
    if (key === 'hideNonMatching') {
      const next = !hideNonMatchingUsers;
      setHideNonMatchingUsers(next);
      persistFilterPrefs({ hideNonMatching: next });
      return;
    }
    if (key === 'prefMatcher') {
      const next = !filterPrefMatcherOn;
      setFilterPrefMatcherOn(next);
      persistFilterPrefs({ prefMatcherOn: next });
      return;
    }
    if (key === 'age') { const next = !filterAgeOn; setFilterAgeOn(next); persistFilterPrefs({ ageOn: next }); }
    else if (key === 'height') { const next = !filterHeightOn; setFilterHeightOn(next); persistFilterPrefs({ heightOn: next }); }
  };

  const handleToggleFilterValue = async (key: 'role' | 'safety' | 'playstyle' | 'howMany' | 'where' | 'status') => {
    if (!filterAccessActive) {
      const ok = await verifyFilterSubscription('filter_option');
      if (!ok) return;
    }
    const cycles: Record<string, readonly string[]> = { role: filterRoleCycleOptions, safety: filterSafetyCycleOptions, playstyle: filterPlaystyleCycleOptions, where: filterWhereCycleOptions };
    const getVal = () => { if (key === 'role') return filterRoleVal; if (key === 'safety') return filterSafetyVal; if (key === 'playstyle') return filterPlaystyleVal; if (key === 'howMany') return filterHowManyVal; if (key === 'status') return filterStatusVal; return filterWhereVal; };
    const setVal = (v: string | null) => {
      if (key === 'role') setFilterRoleVal(v); else if (key === 'safety') setFilterSafetyVal(v);
      else if (key === 'playstyle') setFilterPlaystyleVal(v); else if (key === 'howMany') setFilterHowManyVal(normalizeHowManyFilterValue(v));
      else if (key === 'status') setFilterStatusVal(v);
      else setFilterWhereVal(v);
      persistFilterPrefs({ roleVal: key === 'role' ? v : undefined, safetyVal: key === 'safety' ? v : undefined, playstyleVal: key === 'playstyle' ? v : undefined, howManyVal: key === 'howMany' ? v : undefined, whereVal: key === 'where' ? v : undefined, statusVal: key === 'status' ? v : undefined } as any);
    };
    const current = getVal();
    if (key === 'howMany') {
      setVal(nextHowManyFilterValue(current));
      return;
    }
    if (key === 'status') {
      setVal(nextStatusFilterValue(current));
      return;
    }
    setVal(nextFilterCycleValue(current, cycles[key]));
  };

  const handleToggleFilterGender = async (genderValue: GenderFilterValue) => {
    if (hkmoMenOnlyFilterLocked) return;
    if (!filterAccessActive) {
      const ok = await verifyFilterSubscription('filter_option');
      if (!ok) return;
    }
    const next = filterGenderVals.includes(genderValue)
      ? filterGenderVals.filter((value) => value !== genderValue)
      : [...filterGenderVals, genderValue];
    setFilterGenderVals(next);
    persistFilterPrefs({ genderVals: next });
  };

  const handleAgeRangeChange = (min: number, max: number) => { setFilterAgeMin(min); setFilterAgeMax(max); persistFilterPrefs({ ageMin: min, ageMax: max }); };
  const handleHeightRangeChange = (min: number, max: number) => { setFilterHeightMin(min); setFilterHeightMax(max); persistFilterPrefs({ heightMin: min, heightMax: max }); };

  const handleSaveInitialProfile = async (
    e: React.FormEvent,
    lockedFields: readonly (keyof ProfileCompletionValues)[] = [],
  ) => {
    e.preventDefault();
    setErrorMessage('');
    const isProfileFieldEditable = (field: keyof ProfileCompletionValues) =>
      !lockedFields.includes(field);
    const isManSeekingMan = gender === 'man' && seeking === 'men';
    if (!dob || !gender || !seeking || !height || !weight || (isManSeekingMan && (!rolePref || !safetyPref || !playstylePref || !howManyPref || wherePref === undefined))) { setErrorMessage(t('fillAll')); return; }
    const birthDate = new Date(dob);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) age--;
    if (age < 18) {
      if (!currentUser) return;
      try {
        await workerPost('/api/profile', { profile: { dob } });
        setIsUnderageLocked(true);
      } catch (error) {
        setErrorMessage(`${t('errorSaving')} ${error instanceof Error ? error.message : String(error)}`);
      }
      return;
    }
    if (!currentUser) return;
    try {
      const profileUpdate: Record<string, unknown> = {
        lat: location.lat,
        lng: location.lng,
      };
      const isCompletionFlow = showProfileSetup && !showProfileEditModal;
      const canSetGender = (!isCompletionFlow || profileCompletionMissingFields.gender)
        && (!entry.profileSetup.lockIdentity || profileCompletionMissingFields.gender);
      const canSetSeeking = (!isCompletionFlow || profileCompletionMissingFields.seeking)
        && (!entry.profileSetup.lockIdentity || profileCompletionMissingFields.seeking);
      if (isProfileFieldEditable('seeking') && canSetSeeking) {
        profileUpdate.seeking = seeking;
      }
      if (isProfileFieldEditable('rolePref')) {
        profileUpdate.role_pref = isManSeekingMan ? rolePref : null;
      }
      if (isProfileFieldEditable('safetyPref')) {
        profileUpdate.safety_pref = isManSeekingMan ? safetyPref : null;
      }
      if (isProfileFieldEditable('playstylePref')) {
        profileUpdate.playstyle_pref = isManSeekingMan ? playstylePref : null;
      }
      if (isProfileFieldEditable('howManyPref')) {
        profileUpdate.how_many_pref = isManSeekingMan ? howManyPref : null;
      }
      if (isProfileFieldEditable('wherePref')) {
        profileUpdate.where_pref = isManSeekingMan ? wherePref : null;
      }
      if (isProfileFieldEditable('nonManMode')) {
        profileUpdate.non_man_mode = isManSeekingMan ? null : (normalizeProfileStatus(nonManMode) || DEFAULT_PROFILE_STATUS);
      }
      if (isProfileFieldEditable('dob')) profileUpdate.dob = dob;
      if (isProfileFieldEditable('gender') && canSetGender) {
        profileUpdate.gender = gender;
      }
      if (isProfileFieldEditable('height')) profileUpdate.height = height;
      if (isProfileFieldEditable('weight')) profileUpdate.weight = weight;
      const result = await workerPost('/api/profile', {
        profile: profileUpdate,
      });
      applyOwnProfile(result.profile);
      setProfileUpdateOfferAt(null);
    if (isManSeekingMan) applyDefaultFiltersFromPreferences(rolePref, safetyPref, playstylePref);
      setShowProfileSetup(false);
      setShowProfileEditModal(false);
      loadFilterPrefs();
      await fetchUsersData();
    } catch (error) {
      setErrorMessage(`${t('errorSaving')} ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleProfileUpdateOfferDecision = async (decision: 'use_now' | 'forfeit') => {
    if (profileUpdateOfferBusy) return;
    const notice = rewardNotice;
    if (vipGrantAcknowledgementLockRef.current) return;
    vipGrantAcknowledgementLockRef.current = true;
    setProfileUpdateOfferBusy(true);
    setProfileUpdateOfferError('');
    try {
      const editGiftIds=notice?.giftCampaigns.filter(g=>g.kind==='edit_profile').map(g=>g.id)??[];
      const otherGiftIds=notice?.giftCampaigns.filter(g=>g.kind!=='edit_profile').map(g=>g.id)??[];
      if(otherGiftIds.length) await workerPost('/api/gifts/claim',{campaignIds:otherGiftIds});
      if(editGiftIds.length) await workerPost('/api/gifts/claim',decision==='use_now'?{campaignIds:editGiftIds}:{declineIds:editGiftIds});
      if(profileUpdateOfferAt || notice?.vipGrants.length) await workerPost('/api/rewards/ack', {
        vipGrantIds: notice?.vipGrants.map(({ id }) => id) ?? [],
        profileUpdateOfferAt,
        profileUpdateDecision: decision,
      });
      if(decision==='use_now' && editGiftIds.length) setProfileUpdateOfferAt(new Date().toISOString());
      setRewardNotice(null);
      setProfileUpdateOfferError('');
      setVipGrantAcknowledgementError('');
      if (decision === 'use_now') {
        // The gift clears nothing: open the edit-info screen prefilled with
        // the existing profile. The offer flag stays set until that edit is
        // saved (the save consumes it and needs no edit pass); closing the
        // screen without saving leaves it forced again at next login.
        setErrorMessage('');
        setShowProfileEditModal(true);
      } else {
        setProfileUpdateOfferAt(null);
        // Forfeiting never bypasses mandatory profile completion; only
        // genuinely incomplete profiles are sent to the setup screen.
        const profile = currentUser;
        const isM2M = profile?.gender === 'man' && profile?.seeking === 'men';
        const isComplete = Boolean(
          profile?.dob && profile?.gender && profile?.seeking &&
          profile?.height && profile?.weight &&
          (!isM2M || (profile?.role_pref && profile?.safety_pref &&
            profile?.playstyle_pref && profile?.how_many_pref &&
            profile?.where_pref !== undefined)),
        );
        if (!isComplete) setShowProfileSetup(true);
      }
    } catch {
      setProfileUpdateOfferError(PROFILE_UPDATE_OFFER_COPY[lang].failed);
    } finally {
      vipGrantAcknowledgementLockRef.current = false;
      setProfileUpdateOfferBusy(false);
    }
  };

  // Open a Telegram invoice with a graceful fallback if openInvoice is
  // unavailable (desktop bug, older client). Unknown statuses stay unresolved.
  const startInvoice = (invoiceLink: string): Promise<string> => {
    return new Promise((resolve) => {
      const w = window.Telegram?.WebApp;
      if (w?.openInvoice) {
        w.openInvoice(invoiceLink, (status: string) => {
          resolve(['paid', 'cancelled', 'failed'].includes(status) ? status : 'unsupported');
        });
      } else if (typeof invoiceLink === 'string' && invoiceLink.startsWith('https://t.me/')) {
        try {
          if (w?.openTelegramLink) w.openTelegramLink(invoiceLink);
          else window.open(invoiceLink, '_blank', 'noopener,noreferrer');
        } catch {
          window.open(invoiceLink, '_blank', 'noopener,noreferrer');
        }
        resolve('unsupported'); // client UI can't observe the result; do NOT auto-apply perks
      } else {
        resolve('failed');
      }
    });
  };

  // Ask how to pay. Stars stay the default; a connected wallet adds Gram,
  // priced live at the moment the buyer picks it.
  const choosePaymentRail = async (
    type: string,
    starsMessage: string,
  ): Promise<'stars' | 'gram' | null> => {
    const copy = GRAM_COPY[lang];
    if (!gramPayer) {
      return window.confirm(starsMessage) ? 'stars' : null;
    }
    let quote: any = null;
    try {
      quote = await workerPost('/api/gram/quote', { type });
      if (typeof quote?.wallet === 'string' && quote.wallet) setGramReceivingWallet(quote.wallet);
    } catch {
      quote = null;
    }
    if (!quote?.nanoton) {
      return window.confirm(starsMessage) ? 'stars' : null;
    }
    const gram = Number(quote.nanoton) / 1e9;
    const gramLabel = gram.toFixed(gram >= 1 ? 2 : 4);
    const prompt = [
      starsMessage,
      '',
      copy.payWithGram.replace('{gram}', gramLabel),
      copy.gramConfirm.replace('{gram}', gramLabel).replace('{usd}', Number(quote.usdAmount).toFixed(2)),
    ].join('\n');
    return window.confirm(prompt) ? 'gram' : 'stars';
  };

  const startPurchase = async (type: string) => {
    if (hasPendingPaymentVerification()) {
      throw new Error(t('paymentProcessing'));
    }
    const result = await workerPost('/create-invoice', { userId: currentUser?.id, type });
    if (!result.invoiceLink) throw new Error('The payment service did not return an invoice link.');
    const invoiceStatus = await startInvoice(result.invoiceLink as string);
    if ((type === 'hide_age' || type === 'invisible') &&
        typeof result.purchaseId === 'string' &&
        (invoiceStatus === 'cancelled' || invoiceStatus === 'failed')) {
      try {
        await workerPost('/api/pass-purchase/resolve', {
          purchaseId: result.purchaseId,
          type,
          status: invoiceStatus,
        });
      } catch (error) {
        console.warn('[payment] pass invoice resolution will be retried through the existing invoice', error);
      }
    }
    return invoiceStatus;
  };

  // Gram checkout: quote at the live TON rate, send from the connected wallet,
  // then poll the Worker until the transfer is confirmed on chain.
  const payWithGram = async (type: string): Promise<'paid' | 'pending' | 'cancelled'> => {
    if (!gramPayer) throw new Error(t('gramWalletRequired'));
    if (hasPendingPaymentVerification()) throw new Error(t('paymentProcessing'));

    const intent = await workerPost('/api/gram/intent', {
      userId: currentUser?.id,
      type,
      walletAddress: gramPayer.address,
    });
    if (!intent?.intentId || typeof intent.nanoton !== 'number' || !intent.comment) {
      throw new Error('The payment service did not return a Gram quote.');
    }

    try {
      await gramPayer.pay(intent.nanoton, intent.comment);
    } catch (error) {
      // A wallet rejection is the buyer backing out, not a failure.
      if (error instanceof Error && /reject|cancel|closed/i.test(error.message)) return 'cancelled';
      throw error;
    }

    // The chain confirms within seconds; poll briefly before giving up and
    // letting the buyer come back to it later.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => window.setTimeout(resolve, 2500));
      try {
        const status = await workerPost('/api/gram/status', { intentId: intent.intentId });
        if (status?.status === 'paid') return 'paid';
        if (status?.status === 'expired' || status?.status === 'cancelled') return 'cancelled';
      } catch {
        // Keep polling: a transient status failure does not undo the transfer.
      }
    }
    return 'pending';
  };

  // Pay for a feature on whichever rail the buyer picks. Returns 'paid' once
  // the entitlement is credited, 'pending' when the chain has not confirmed
  // yet, 'cancelled' when the buyer backs out, and null when they declined
  // the prompt entirely.
  const purchaseWithRail = async (
    type: string,
    starsMessage: string,
  ): Promise<'paid' | 'pending' | 'cancelled' | 'unsupported' | null> => {
    const rail = await choosePaymentRail(type, starsMessage);
    if (!rail) return null;
    if (rail === 'gram') return payWithGram(type);
    return (await startPurchase(type)) as 'paid' | 'pending' | 'cancelled' | 'unsupported';
  };

  // One spin. The server picks the prize; this only animates it and reports it.
  const handleSpin = async () => {
    if (!starWheelEnabled || spinBusy) return;
    if (!currentUser) return;
    if ((spinState?.chances ?? 0) < 1) {
      setSpinNotice(spinWheelCopy[lang].chancesLeft.replace('{n}', '0'));
      return;
    }
    setSpinNotice('');
    setSpinResult(null);
    setSpinBusy(true);
    try {
      const result = await workerPost('/api/spin');
      const prizeKey = typeof result.prizeKey === 'string' ? result.prizeKey as SpinPrizeKey : null;
      const durationDays = Number.isSafeInteger(result.durationDays) ? Number(result.durationDays) : null;
      setSpinResult({
        prizeKey,
        durationDays,
        expiresAt: typeof result.expiresAt === 'string' ? result.expiresAt : null,
      });
      if (Number.isSafeInteger(result.chances)) {
        setSpinState((previous) => previous ? { ...previous, chances: Number(result.chances) } : previous);
      }
      if (prizeKey) {
        // A won prize changes the caller's own entitlements, so refresh the
        // profile-backed state rather than guessing which field moved.
        void refreshSpinStateRef.current?.().catch(() => {});
        void fetchUsersData?.();
      }
    } catch (error) {
      setSpinNotice(error instanceof Error ? error.message : spinWheelCopy[lang].lost);
    } finally {
      setSpinBusy(false);
    }
  };

  // Buy one spin on the chosen rail. Stars opens a Telegram invoice; Gram
  // returns a TON transfer payload for the connected wallet.
  const handleBuySpin = async (rail: 'stars' | 'gram') => {
    if (spinBusy) return;
    const copy = spinWheelCopy[lang];
    if (!currentUser?.username) {
      setSpinNotice(copy.buyStars);
      return;
    }
    setSpinNotice('');
    setSpinBusy(true);
    try {
      if (rail === 'gram') {
        if (!gramPayer) {
          setSpinNotice(GRAM_COPY[lang].gramWalletRequired);
          return;
        }
        const purchase = await workerPost('/api/spin/purchase', {
          rail: 'gram',
          walletAddress: gramPayer.address,
        });
        if (typeof purchase?.wallet === 'string' && purchase.wallet) {
          setGramReceivingWallet(purchase.wallet);
        }
        try {
          await gramPayer.pay(Number(purchase.nanoton), String(purchase.comment || ''));
        } catch (error) {
          // A wallet rejection is the buyer backing out, not a failure.
          if (error instanceof Error && /reject|cancel|closed/i.test(error.message)) return;
          throw error;
        }
        // The chain takes a moment; poll the shared status route until the
        // credit lands or the quote expires.
        for (let attempt = 0; attempt < 20; attempt += 1) {
          try {
            const status = await workerPost('/api/spin/status', { intentId: purchase.intentId });
            if (status.status === 'paid') {
              await refreshSpinStateRef.current?.();
              setSpinNotice(GRAM_COPY[lang].gramPaid);
              return;
            }
            if (status.status === 'expired' || status.status === 'cancelled') break;
          } catch {
            // The next attempt retries the same intent.
          }
          await new Promise((resolve) => window.setTimeout(resolve, 3000));
        }
        setSpinNotice(GRAM_COPY[lang].gramPending);
        return;
      }

      const purchase = await workerPost('/api/spin/purchase', { rail: 'stars' });
      if (typeof purchase.invoiceLink !== 'string') {
        throw new Error('The payment service did not return a spin invoice.');
      }
      const intentId = String(purchase.intentId || '');
      const invoiceStatus = await startInvoice(purchase.invoiceLink);
      if (invoiceStatus === 'paid') {
        for (let attempt = 0; attempt < 12; attempt += 1) {
          try {
            const status = await workerPost('/api/spin/status', { intentId });
            if (status.status === 'paid') {
              await refreshSpinStateRef.current?.();
              return;
            }
          } catch {
            // The credit can land after Telegram closes the invoice.
          }
          if (attempt < 11) await new Promise((resolve) => window.setTimeout(resolve, 500));
        }
        await refreshSpinStateRef.current?.();
      } else if (invoiceStatus !== 'unsupported') {
        try { await workerPost('/api/spin/cancel', { intentId }); } catch {}
      }
    } catch (error) {
      setSpinNotice(error instanceof Error ? error.message : copy.buyStars);
    } finally {
      setSpinBusy(false);
    }
  };

  const handleSendFlyingMessage = async () => {
    const text = flyingMessageText.trim();
    if (!flyingMessageEnabled || !text || sendingFlyingMessage) return;
    dismissFlyingMessageNotice();
    setSendingFlyingMessage(true);
    try {
      const result = await workerPost('/api/messages', { text });
      if (result.message) {
        mergeFlyingMessages([result.message as FlyingMessage]);
        setFlyingMessageText('');
        setFlyingCooldownUntil(Date.now() + 60_000);
        return;
      }

      if (result.ok === true) {
        throw new Error('The message service returned an incomplete response. Please try again later.');
      }
      if (!result.invoiceLink || !result.intentId) {
        throw new Error('The payment service returned an incomplete invoice response. Please try again later.');
      }
      const invoiceStatus = await startInvoice(result.invoiceLink as string);
      if (invoiceStatus === 'paid') {
        let paidMessage: FlyingMessage | null = null;
        let terminalOutcome: FlyingMessageTerminalOutcome | null = null;
        for (let attempt = 0; attempt < 12; attempt++) {
          try {
            const fulfillment = await workerPost('/api/messages/status', { intentId: result.intentId });
            const resolution = getFlyingMessagePurchaseResolution(
              invoiceStatus,
              result.intentId,
              fulfillment,
              currentUser?.id,
              entry.botKey,
            );
            if (
              resolution.outcome === 'refunded' ||
              resolution.outcome === 'rejected' ||
              resolution.outcome === 'cancelled'
            ) {
              terminalOutcome = resolution.outcome;
              break;
            }
            if (resolution.message) {
              paidMessage = resolution.message;
              break;
            }
          } catch {
            // The webhook may still be processing; keep checking briefly.
          }
          await new Promise((resolve) => window.setTimeout(resolve, 500));
        }
        if (paidMessage) {
          mergeFlyingMessages([paidMessage]);
          setFlyingMessageText((current) =>
            getFlyingMessageDraftAfterOutcome(current, text, 'fulfilled'),
          );
          setFlyingCooldownUntil(Date.now() + 60_000);
          dismissFlyingMessageNotice();
        } else if (terminalOutcome === 'refunded') {
          setFlyingMessageText((current) =>
            getFlyingMessageDraftAfterOutcome(current, text, terminalOutcome),
          );
          showFlyingMessageNotice(
            flyingMessageCopy[lang].paymentRefunded,
            shouldPersistFlyingMessageOutcome(terminalOutcome),
          );
        } else if (terminalOutcome === 'rejected') {
          setFlyingMessageText((current) =>
            getFlyingMessageDraftAfterOutcome(current, text, terminalOutcome),
          );
          showFlyingMessageNotice(
            flyingMessageCopy[lang].paymentRejected,
            shouldPersistFlyingMessageOutcome(terminalOutcome),
          );
        } else if (terminalOutcome === 'cancelled') {
          setFlyingMessageText((current) =>
            getFlyingMessageDraftAfterOutcome(current, text, terminalOutcome),
          );
          showFlyingMessageNotice(t('paymentCancelled'));
        } else {
          showFlyingMessageNotice(flyingMessageCopy[lang].paymentProcessing);
        }
      } else if (invoiceStatus === 'unsupported') {
        showFlyingMessageNotice(flyingMessageCopy[lang].invoiceFallback);
      } else {
        try { await workerPost('/api/messages/cancel', { intentId: result.intentId }); } catch {}
        setFlyingMessageText(text);
        showFlyingMessageNotice(t('paymentCancelled'));
      }
    } catch (error) {
      const apiError = error as Error & { retryAfter?: number };
      if (apiError.retryAfter) setFlyingCooldownUntil(Date.now() + apiError.retryAfter * 1000);
      showFlyingMessageNotice(apiError.message || 'Message could not be sent.');
    } finally {
      setSendingFlyingMessage(false);
    }
  };

  const verifyFilterSubscription = async (
    location: FilterRenewalLocation,
    allowActiveRenewal = false,
  ): Promise<boolean> => {
    if (hasPendingPaymentVerification()) {
      alert(t('paymentProcessing'));
      return false;
    }
    if (allowActiveRenewal && !filterSubscriptionActive) return false;
    if (filterAccessActive && !allowActiveRenewal) return true;
    if (filterAccessPurchaseInProgressRef.current) return false;
    // Take the guard before awaiting the quote so a second tap cannot race it.
    filterAccessPurchaseInProgressRef.current = true;
    setIsFilterAccessRenewing(true);
    const purchaseAccountId = currentUser?.id ?? null;
    try {
      const status = await purchaseWithRail(
        'change_filter',
        allowActiveRenewal ? FILTER_EARLY_RENEWAL_PROMPT_COPY[lang] : t('filterSubPrompt'),
      );
      if (!status) return false;
      const minimumExpiry = getMinimumFilterSubscriptionExpiry(uiClock, filterSubUntilRef.current);
      let profile: UserProfile | null = null;
      let marker: PendingAccessRecheck | null = null;
      if (status === 'paid') {
        if (purchaseAccountId) {
          marker = await persistPendingAccessRecheck({
            accountId: purchaseAccountId,
            entitlement: 'filter',
            minimumExpiry,
            location,
            allowActiveRenewal,
          });
        }
        profile = await waitForPaidProfile((value) =>
          isPaidEntitlementConfirmed(status, value, 'filter', minimumExpiry),
          true,
          marker,
        );
      }
      const outcome = getPaidEntitlementOutcome(status, profile, 'filter', minimumExpiry);
      if (outcome === 'confirmed') {
        void reportFilterRenewalConfirmed(status, marker, profile);
        clearPendingAccessRecheck(marker);
        return true;
      }
      if (outcome === 'pending') {
        trackEvent('filter_renewal_pending', { location });
        alert(status === 'paid' ? t('paymentProcessing') : GRAM_COPY[lang].gramPending);
      } else if (outcome === 'unsupported') {
        trackEvent('filter_renewal_pending', { location });
      } else if (outcome === 'cancelled') {
        trackEvent('filter_renewal_cancelled', { location });
        alert(t('paymentCancelled'));
      }
    } catch (err) {
      console.error('Invoice error:', err);
      alert(t('paymentCancelled'));
    } finally {
      filterAccessPurchaseInProgressRef.current = false;
      setIsFilterAccessRenewing(false);
    }
    return false;
  };

  const handleRenewFilterAccess = async (
    location: FilterRenewalLocation,
    allowActiveRenewal = false,
  ) => {
    trackEvent('filter_renewal_cta_clicked', { location });
    if (filterAccessPurchaseInProgressRef.current) return;
    if (allowActiveRenewal && !filterSubscriptionActive) return;
    if (hasPendingPaymentVerification()) {
      alert(t('paymentProcessing'));
      return;
    }
    if (filterAccessActive && !allowActiveRenewal) return;
    await verifyFilterSubscription(location, allowActiveRenewal);
  };

  const FILTER_SUB_KEY = 'whos_nearby_filter_sub_until';

  const resetFilterPreferences = (removeSaved = true) => {
    setHideNonMatchingUsers(DEFAULT_FILTER_PREFERENCES.hideNonMatching);
    setFilterAgeOn(DEFAULT_FILTER_PREFERENCES.ageOn);
    setFilterAgeMin(DEFAULT_FILTER_PREFERENCES.ageMin);
    setFilterAgeMax(DEFAULT_FILTER_PREFERENCES.ageMax);
    setFilterHeightOn(DEFAULT_FILTER_PREFERENCES.heightOn);
    setFilterHeightMin(DEFAULT_FILTER_PREFERENCES.heightMin);
    setFilterHeightMax(DEFAULT_FILTER_PREFERENCES.heightMax);
    setFilterGenderVals([...DEFAULT_FILTER_PREFERENCES.genderVals]);
    setFilterPrefMatcherOn(DEFAULT_FILTER_PREFERENCES.prefMatcherOn);
    setFilterRoleVal(DEFAULT_FILTER_PREFERENCES.roleVal);
    setFilterSafetyVal(DEFAULT_FILTER_PREFERENCES.safetyVal);
    setFilterPlaystyleVal(DEFAULT_FILTER_PREFERENCES.playstyleVal);
    setFilterHowManyVal(DEFAULT_FILTER_PREFERENCES.howManyVal);
    setFilterWhereVal(DEFAULT_FILTER_PREFERENCES.whereVal);
    setFilterStatusVal(DEFAULT_FILTER_PREFERENCES.statusVal);
    if (removeSaved) {
      try { removeFilterPreferences(localStorage, currentUser?.id); } catch {}
    }
  };

  const applyOwnProfile = (profile: any) => {
    if (!profile) return;
    setCurrentUser((previous) => previous ? { ...previous, ...profile } : profile);
    if ('vip_expiry' in profile) setVipExpiry(profile.vip_expiry || null);
    setHideAge(profile.hide_age === true);
    setHideAgeExpiry(profile.hide_age_expiry || null);
    setInvisibleExpiry(profile.invisible_expiry || null);
    setGridVisible(profile.grid_visible ?? true);
    setMapVisible(profile.map_visible ?? false);
    const subscriptionExpiry = profile.filter_sub_expiry
      ? new Date(profile.filter_sub_expiry).getTime()
      : 0;
    const validExpiry = Number.isFinite(subscriptionExpiry) && subscriptionExpiry > Date.now()
      ? subscriptionExpiry
      : 0;
    setFilterSubUntil(validExpiry);
    filterSubUntilRef.current = validExpiry;
    try {
      if (validExpiry) localStorage.setItem(FILTER_SUB_KEY, String(validExpiry));
      else localStorage.removeItem(FILTER_SUB_KEY);
    } catch {}
  };
  applyOwnProfileRef.current = applyOwnProfile;

  const confirmPendingAccess = (marker: PendingAccessRecheck, profile: UserProfile) => {
    if (!isPendingAccessConfirmed(marker, profile)) return false;
    applyOwnProfileRef.current(profile);
    if (marker.entitlement === 'filter') {
      void reportFilterRenewalConfirmed(marker.paymentStatus, marker, profile);
    } else if (marker.entitlement === 'invisible') {
      setInvisibleNotice('active');
      setView('grid');
      void fetchUsersData();
    } else if (marker.entitlement === 'hideAge') {
      setHideAgeNotice('active');
    } else if (marker.entitlement === 'editProfile') {
      setShowProfileEditModal(true);
    }
    clearPendingAccessRecheck(marker);
    return true;
  };
  confirmPendingAccessRef.current = confirmPendingAccess;

  const waitForPaidProfile = async (
    isGranted: (profile: any) => boolean,
    applyUnconfirmedProfile = true,
    initialMarker: PendingAccessRecheck | null = null,
  ) => {
    let latestProfile: any = null;
    let marker = initialMarker;
    paidProfileVerificationInProgressRef.current = true;
    try {
      for (let attempt = 0; attempt < 6; attempt++) {
        let retryDelayMs = 500;
        if (marker) {
          if (!shouldContinueAccessRechecks(marker.attempts, marker.startedAt, Date.now())) break;
          const updatedMarker = { ...marker, attempts: marker.attempts + 1 };
          marker = updatedMarker;
          try { savePendingAccessRecheck(localStorage, updatedMarker); } catch {}
        }
        try {
          const result = marker
            ? await checkPendingAccessProfile(
              marker,
              async () => (await workerPost('/api/profile/check')).profile,
            )
            : {
              status: 'pending' as const,
              profile: (await workerPost('/api/profile/check')).profile,
              error: null,
            };
          if (result.status === 'unavailable') throw result.error;
          latestProfile = result.profile;
          const profileMatchesAccount = !marker || String(latestProfile?.id) === marker.accountId;
          const entitlementConfirmed = latestProfile && profileMatchesAccount &&
            (marker ? result.status === 'confirmed' : isGranted(latestProfile));
          if (latestProfile && profileMatchesAccount && (applyUnconfirmedProfile || isGranted(latestProfile))) {
            applyOwnProfile(latestProfile);
          }
          if (entitlementConfirmed) return latestProfile;
        } catch (error) {
          console.warn('Paid access is awaiting Worker profile confirmation.', error);
          retryDelayMs = getAccessRecheckRetryDelayMs(error);
        }
        if (attempt < 5) {
          await new Promise((resolve) => window.setTimeout(resolve, retryDelayMs));
        }
      }
      return latestProfile;
    } finally {
      paidProfileVerificationInProgressRef.current = false;
      if (marker) {
        try { savePendingAccessRecheck(localStorage, marker); } catch {}
        if (pendingAccessRecheckRef.current?.accountId === marker.accountId &&
            pendingAccessRecheckRef.current?.startedAt === marker.startedAt) {
          pendingAccessRecheckRef.current = marker;
        }
        setPendingAccessRecheck((current) =>
          current?.accountId === marker?.accountId && current?.startedAt === marker?.startedAt
            ? marker
            : current,
        );
      }
    }
  };

  useEffect(() => {
    if (!isReady || !currentUserId) {
      setPendingAccessRecoveryAccountId(null);
      return;
    }
    const accountId = currentUserId;
    setPendingAccessRecoveryAccountId(null);
    let cancelled = false;
    const syncPendingAccessRecheck = () => {
      let pending: PendingAccessRecheck | null = null;
      try { pending = loadPendingAccessRecheck(localStorage, accountId, Date.now()); } catch {}
      pendingAccessRecheckRef.current = pending;
      setPendingAccessRecheck(pending);
    };
    syncPendingAccessRecheck();
    const recoverPendingAccessRecheck = async () => {
      try {
        const response = await workerPostRef.current('/api/access-recovery/recover');
        if (cancelled || currentUserRef.current?.id !== accountId) return;
        if (!response || !Object.prototype.hasOwnProperty.call(response, 'pending')) {
          throw new Error('Invalid pending access recovery response.');
        }

        let recoveredMarker: PendingAccessRecheck | null = null;
        if (response.pending !== null) {
          const remote = response.pending;
          if (!remote || typeof remote !== 'object' || Array.isArray(remote)) {
            throw new Error('Invalid pending access recovery record.');
          }
          recoveredMarker = createPendingAccessRecheck({
            accountId,
            entitlement: remote.entitlement as PendingAccessRecheck['entitlement'],
            startedAt: Number(remote.startedAt),
            createdAt: Number(remote.createdAt),
            minimumExpiry: Number(remote.minimumExpiry),
            ...(remote.entitlement === 'filter'
              ? {
                location: remote.location as PendingAccessRecheck['location'],
                allowActiveRenewal: remote.allowActiveRenewal,
              }
              : {}),
          });
          if (!recoveredMarker) throw new Error('Invalid pending access recovery record.');
        }

        let localMarker: PendingAccessRecheck | null = null;
        try { localMarker = loadPendingAccessRecheck(localStorage, accountId, Date.now()); } catch {}
        const selectedMarker = selectMostRecentPendingAccessRecheck(
          localMarker,
          recoveredMarker,
          accountId,
        );
        if (!selectedMarker) {
          pendingAccessRecheckRef.current = null;
          setPendingAccessRecheck(null);
          return;
        }

        try { savePendingAccessRecheck(localStorage, selectedMarker); } catch {}
        pendingAccessRecheckRef.current = selectedMarker;
        setPendingAccessRecheck(selectedMarker);
        if (selectedMarker === localMarker &&
            (!recoveredMarker || localMarker?.startedAt > recoveredMarker.startedAt)) {
          void queuePendingAccessRecoverySave(selectedMarker);
        }
      } catch (error) {
        if (!cancelled) {
          console.warn('Could not restore pending payment status from the Worker.', error);
        }
      } finally {
        if (!cancelled && currentUserRef.current?.id === accountId) {
          setPendingAccessRecoveryAccountId(accountId);
        }
      }
    };
    void recoverPendingAccessRecheck();
    const handlePendingAccessStorage = (event: StorageEvent) => {
      if (event.key === PENDING_ACCESS_RECHECK_STORAGE_KEY) syncPendingAccessRecheck();
    };
    window.addEventListener('storage', handlePendingAccessStorage);
    return () => {
      cancelled = true;
      window.removeEventListener('storage', handlePendingAccessStorage);
    };
  }, [isReady, currentUserId]);

  useEffect(() => {
    const pending = pendingAccessRecheck;
    if (!pending || !isReady) return;
    if (paidProfileVerificationInProgressRef.current) return;
    const activeUser = currentUserRef.current;
    if (!activeUser || currentUserId !== pending.accountId) return;
    const confirmed = isPendingAccessConfirmed(pending, activeUser);
    const complete = (profile: UserProfile) => confirmPendingAccessRef.current(pending, profile);
    if (confirmed) {
      complete(activeUser);
      return;
    }
    if (pending.entitlement === 'filter' && filterAccessActive && !pending.allowActiveRenewal) {
      clearPendingAccessRecheck(pending);
      return;
    }

    const markerKey = `${pending.accountId}:${pending.entitlement}:${pending.startedAt}`;
    if (accessRecheckAttemptsRef.current.key !== markerKey) {
      accessRecheckAttemptsRef.current = { key: markerKey, attempts: pending.attempts };
    } else {
      accessRecheckAttemptsRef.current.attempts = Math.max(
        accessRecheckAttemptsRef.current.attempts,
        pending.attempts,
      );
    }
    let timeoutId: number | null = null;
    let stopped = false;
    const stop = (clearMarker = false) => {
      if (stopped) return;
      stopped = true;
      if (clearMarker) clearPendingAccessRecheck(pending);
    };
    const pauseForManualRetry = () => {
      if (stopped) return;
      const attempts = Math.max(
        pending.attempts,
        accessRecheckAttemptsRef.current.attempts,
      );
      if (attempts !== pending.attempts) {
        const retainedMarker = { ...pending, attempts };
        try { savePendingAccessRecheck(localStorage, retainedMarker); } catch {}
        pendingAccessRecheckRef.current = retainedMarker;
        setPendingAccessRecheck((current) =>
          current?.accountId === pending.accountId && current?.startedAt === pending.startedAt
            ? retainedMarker
            : current,
        );
      }
      stopped = true;
    };
    const scheduleNext = () => {
      if (stopped) return;
      if (!shouldContinueAccessRechecks(accessRecheckAttemptsRef.current.attempts, pending.startedAt, Date.now())) {
        pauseForManualRetry();
        return;
      }
      timeoutId = window.setTimeout(() => { void recheck(); }, ACCESS_RECHECK_INTERVAL_MS);
    };
    const recheck = async () => {
      if (stopped) return;
      if (currentUserId !== pending.accountId) {
        stop(true);
        return;
      }
      let latestMarker: PendingAccessRecheck | null = null;
      try { latestMarker = loadPendingAccessRecheck(localStorage, pending.accountId, Date.now()); } catch {}
      if (latestMarker && latestMarker.startedAt !== pending.startedAt) {
        stop();
        return;
      }
      if (latestMarker?.startedAt === pending.startedAt) {
        accessRecheckAttemptsRef.current.attempts = Math.max(
          accessRecheckAttemptsRef.current.attempts,
          latestMarker.attempts,
        );
      }
      if (!shouldContinueAccessRechecks(accessRecheckAttemptsRef.current.attempts, pending.startedAt, Date.now())) {
        pauseForManualRetry();
        return;
      }
      const nextMarker = { ...pending, attempts: accessRecheckAttemptsRef.current.attempts + 1 };
      accessRecheckAttemptsRef.current.attempts = nextMarker.attempts;
      try { savePendingAccessRecheck(localStorage, nextMarker); } catch {}
      try {
        const response = await workerPostRef.current('/api/profile/check');
        if (stopped) return;
        if (currentUserId !== pending.accountId) {
          stop(true);
          return;
        }
        const profile = response?.profile as UserProfile | undefined;
        if (profile && String(profile.id) === pending.accountId) {
          if (isPendingAccessConfirmed(pending, profile)) {
            complete(profile);
            stop();
            return;
          }
          applyOwnProfileRef.current(profile);
          if (pending.entitlement === 'filter' && filterAccessActive && !pending.allowActiveRenewal) {
            stop(true);
            return;
          }
        }
      } catch (error) {
        console.warn('Could not confirm pending access yet; will retry within the verification window.', error);
      }
      scheduleNext();
    };

    scheduleNext();
    return () => {
      stopped = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [pendingAccessRecheck, isReady, currentUserId, filterAccessActive]);

  const retryPendingPaymentCheck = async () => {
    const pending = pendingAccessRecheckRef.current;
    const accountId = currentUserRef.current?.id;
    const now = Date.now();
    if (!pending || !accountId || accountId !== pending.accountId ||
        isPaymentRetryRunning || paidProfileVerificationInProgressRef.current) return;
    if (!canRetryPendingPaymentCheck(pending, accountId, now)) return;

    setIsPaymentRetryRunning(true);
    try {
      const retryMarker = await persistPendingAccessRecheck({
        accountId: pending.accountId,
        entitlement: pending.entitlement,
        startedAt: now,
        createdAt: pending.createdAt,
        minimumExpiry: pending.minimumExpiry,
        ...(pending.entitlement === 'filter'
          ? { location: pending.location, allowActiveRenewal: pending.allowActiveRenewal }
          : {}),
      });
      if (!retryMarker) return;

      accessRecheckAttemptsRef.current = {
        key: `${retryMarker.accountId}:${retryMarker.entitlement}:${retryMarker.startedAt}`,
        attempts: 0,
      };
      const confirmsThisAccount = (profile: any) =>
        isPendingAccessConfirmed(retryMarker, profile);
      const profile = await waitForPaidProfile(confirmsThisAccount, false, retryMarker);
      if (profile && confirmsThisAccount(profile)) {
        confirmPendingAccess(retryMarker, profile as UserProfile);
      }
    } catch (error) {
      console.warn('Manual paid-access verification did not finish.', error);
    } finally {
      setIsPaymentRetryRunning(false);
    }
  };

  const loadFilterPrefs = () => {
    try {
      let subUntil = filterSubUntilRef.current;
      // Drop expired cached subscriptions so stale localStorage can't grant access.
      if (subUntil && subUntil <= uiClock) {
        subUntil = 0;
        try { localStorage.removeItem(FILTER_SUB_KEY); } catch {}
      }
      setFilterSubUntil(subUntil); filterSubUntilRef.current = subUntil;
      const saved = loadFilterPreferences(localStorage, currentUser?.id, filterAccessActive);
      if (!filterAccessActive) {
        resetFilterPreferences(false);
        return;
      }
      if (!saved) { resetFilterPreferences(false); return; }
      setHideNonMatchingUsers(!!saved.hideNonMatching);
      setFilterAgeOn(!!saved.ageOn);
      if (typeof saved.ageMin === 'number') setFilterAgeMin(saved.ageMin);
      if (typeof saved.ageMax === 'number') setFilterAgeMax(saved.ageMax);
      setFilterHeightOn(!!saved.heightOn);
      if (typeof saved.heightMin === 'number') setFilterHeightMin(saved.heightMin);
      if (typeof saved.heightMax === 'number') setFilterHeightMax(saved.heightMax);
      setFilterGenderVals(normalizeGenderFilterValues(saved.genderVals));
      setFilterPrefMatcherOn(saved.prefMatcherOn !== false);
      if (saved.roleVal !== undefined) setFilterRoleVal(saved.roleVal);
      if (saved.safetyVal !== undefined) setFilterSafetyVal(saved.safetyVal === 'Off' ? null : saved.safetyVal);
      if (saved.playstyleVal !== undefined) setFilterPlaystyleVal(saved.playstyleVal === 'Off' ? null : saved.playstyleVal);
      if (saved.howManyVal !== undefined) {
        setFilterHowManyVal(normalizeHowManyFilterValue(saved.howManyVal));
      }
      if (saved.whereVal !== undefined) setFilterWhereVal(saved.whereVal === 'Off' ? null : saved.whereVal);
      if (saved.statusVal !== undefined) setFilterStatusVal(normalizeProfileStatus(saved.statusVal));
    } catch (e) {
      console.error('Load filter prefs error:', e);
      resetFilterPreferences();
    }
  };
  loadFilterPrefsRef.current = loadFilterPrefs;

  const persistFilterPrefs = (next: any) => {
    try {
      if (!currentUser?.id) return;
      if (!paidUnlocked && filterSubUntilRef.current <= uiClock) return;
      const saved = { hideNonMatching: next.hideNonMatching !== undefined ? next.hideNonMatching : hideNonMatchingUsers, ageOn: next.ageOn !== undefined ? next.ageOn : filterAgeOn, ageMin: next.ageMin !== undefined ? next.ageMin : filterAgeMin, ageMax: next.ageMax !== undefined ? next.ageMax : filterAgeMax, heightOn: next.heightOn !== undefined ? next.heightOn : filterHeightOn, heightMin: next.heightMin !== undefined ? next.heightMin : filterHeightMin, heightMax: next.heightMax !== undefined ? next.heightMax : filterHeightMax, genderVals: next.genderVals !== undefined ? normalizeGenderFilterValues(next.genderVals) : filterGenderVals, prefMatcherOn: next.prefMatcherOn !== undefined ? next.prefMatcherOn : filterPrefMatcherOn, roleVal: next.roleVal !== undefined ? next.roleVal : filterRoleVal, safetyVal: next.safetyVal !== undefined ? next.safetyVal : filterSafetyVal, playstyleVal: next.playstyleVal !== undefined ? next.playstyleVal : filterPlaystyleVal, howManyVal: next.howManyVal !== undefined ? next.howManyVal : filterHowManyVal, whereVal: next.whereVal !== undefined ? next.whereVal : filterWhereVal, statusVal: next.statusVal !== undefined ? next.statusVal : filterStatusVal };
      saveFilterPreferences(localStorage, currentUser.id, saved);
    } catch (e) { console.error('Persist filter prefs error:', e); }
  };

  useEffect(() => {
    if (!isReady || !currentUser?.id) return;
    loadFilterPrefsRef.current?.();
  }, [isReady, currentUser?.id, filterAccessActive]);

  useEffect(() => {
    const accountId = currentUser?.id ?? null;
    if (!isReady || !accountId) {
      previousFilterAccessRef.current = { accountId: null, active: false };
      return;
    }

    const previous = previousFilterAccessRef.current;
    const current = { accountId, active: filterAccessActive };
    if (shouldNotifyFilterAccessEnded(previous, current)) {
      const eventKey = [
        accountId,
        isAdmin ? 'admin' : '',
        isVip ? 'vip' : '',
        vipExpiry || '',
        globalVipUntil,
        filterSubUntil,
      ].join('|');
      if (filterAccessNoticeEventRef.current !== eventKey) {
        filterAccessNoticeEventRef.current = eventKey;
        setFilterAccessNotice('ended');
      }
    } else if (shouldNotifyFilterAccessRestored(previous, current)) {
      setFilterAccessNotice('restored');
    }
    previousFilterAccessRef.current = current;
  }, [isReady, currentUser?.id, filterAccessActive, isAdmin, isVip, vipExpiry, globalVipUntil, filterSubUntil, lang]);

  useEffect(() => {
    const activeUserId = currentUser?.id;
    const activeUserDob = currentUser?.dob;
    if (!isReady || !activeUserId || !hideAge) return;
    const hideAgeUntil = hideAgeExpiry ? Date.parse(hideAgeExpiry) : 0;
    const paidHideAgeActive = Number.isFinite(hideAgeUntil) && hideAgeUntil > uiClock;
    if (paidUnlocked || paidHideAgeActive) return;

    setHideAgeNotice('ended');
    const ownAge = calculateAge(activeUserDob);
    setHideAge(false);
    setHideAgeExpiry(null);
    setCurrentUser((previous) => previous?.id === activeUserId
      ? { ...previous, hide_age: false, hide_age_expiry: null, age: ownAge }
      : previous);
    setUsers((previous) => previous.map((user) => user.id === activeUserId
      ? { ...user, hide_age: false, age: calculateAge(user.dob) ?? ownAge }
      : user));
    setSelectedProfile((previous) => previous?.id === activeUserId
      ? { ...previous, hide_age: false, hide_age_expiry: null, age: calculateAge(previous.dob) ?? ownAge }
      : previous);
    void workerPostRef.current('/api/profile', { profile: { hide_age: false } })
      .catch((error) => console.warn('Could not restore age visibility after entitlement expiry:', error));
  }, [isReady, currentUser?.id, currentUser?.dob, hideAge, hideAgeExpiry, paidUnlocked, uiClock]);

  useEffect(() => {
    const activeUserId = currentUser?.id;
    if (!isReady || !activeUserId || gridVisible || !invisibleExpiry) return;
    const expiresAt = Date.parse(invisibleExpiry);
    if (!Number.isFinite(expiresAt)) return;

    let active = true;
    let timer: number | null = null;
    const restoreGridVisibility = async () => {
      const waitMs = expiresAt - Date.now();
      if (waitMs > 0) {
        timer = window.setTimeout(() => { void restoreGridVisibility(); }, waitMs);
        return;
      }

      try {
        const result = await workerPostRef.current('/api/profile', { profile: { grid_visible: true } });
        const profile = result?.profile;
        if (!active) return;
        if (!profile || profile.grid_visible !== true) {
          throw new Error('The server did not confirm restored grid visibility.');
        }
        applyOwnProfile(profile);
        setUsers((previous) => previous.map((user) => user.id === activeUserId
          ? { ...user, ...profile, grid_visible: true }
          : user));
        if (!paidUnlocked) setInvisibleNotice('ended');
        void fetchUsersDataRef.current?.();
      } catch (error) {
        console.warn('Could not restore grid visibility after invisibility expiry; retrying:', error);
        if (active) timer = window.setTimeout(() => { void restoreGridVisibility(); }, 15_000);
      }
    };

    timer = window.setTimeout(() => { void restoreGridVisibility(); }, Math.max(0, expiresAt - Date.now()));
    return () => {
      active = false;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [isReady, currentUser?.id, gridVisible, invisibleExpiry, paidUnlocked]);

  useEffect(() => {
    const activeUserId = currentUser?.id;
    if (!isReady || !activeUserId || !hideAge || !paidUnlocked) return;
    const now = Date.now();
    const boundedVipExpiries = [
      vipExpiry ? Date.parse(vipExpiry) : 0,
      globalVipUntil,
    ].filter((expiry) => Number.isFinite(expiry) && expiry > now);
    const vipUntil = Math.max(0, ...boundedVipExpiries);
    const savedHideAgeUntil = hideAgeExpiry ? Date.parse(hideAgeExpiry) : 0;
    if (!vipUntil || vipUntil <= savedHideAgeUntil || hideAgeSyncTargetRef.current >= vipUntil) return;

    hideAgeSyncTargetRef.current = vipUntil;
    void workerPostRef.current('/api/profile', { profile: { hide_age: true } })
      .then((result) => {
        const profile = result?.profile;
        if (!profile || typeof profile !== 'object') return;
        setHideAgeExpiry(profile.hide_age_expiry || null);
        setCurrentUser((previous) => previous?.id === activeUserId ? { ...previous, ...profile } : previous);
        setUsers((previous) => previous.map((user) => user.id === activeUserId ? { ...user, ...profile } : user));
        setSelectedProfile((previous) => previous?.id === activeUserId ? { ...previous, ...profile } : previous);
      })
      .catch((error) => {
        hideAgeSyncTargetRef.current = 0;
        console.warn('Could not extend hidden-age access through VIP:', error);
      });
  }, [isReady, currentUser?.id, hideAge, hideAgeExpiry, paidUnlocked, vipExpiry, globalVipUntil]);

  const handleRenewInvisibility = async (allowActiveRenewal = false) => {
    if (!currentUser || invisiblePurchaseInProgressRef.current) return;
    const passActive = isPaidEntitlementActive({
      grid_visible: gridVisible,
      invisible_expiry: invisibleExpiry,
    }, 'invisible');
    if (allowActiveRenewal !== passActive) return;
    if (hasPendingPaymentVerification()) {
      alert(t('paymentProcessing'));
      return;
    }
    const status = await purchaseWithRail('invisible', t('invisiblePrompt'));
    if (!status) return;
    invisiblePurchaseInProgressRef.current = true;
    setIsInvisibleRenewing(true);
    let marker: PendingAccessRecheck | null = null;
    try {
      const currentExpiry = invisibleExpiry ? Date.parse(invisibleExpiry) : 0;
      const minimumExpiry = getMinimumPaidEntitlementExpiry(Date.now(), currentExpiry);

      if (status === 'paid') {
        marker = await persistPendingAccessRecheck({
          accountId: currentUser.id,
          entitlement: 'invisible',
          minimumExpiry,
        });
        const profile = await waitForPaidProfile((value) =>
          isPaidEntitlementConfirmed('paid', value, 'invisible', minimumExpiry),
          false,
          marker,
        );
        const outcome = getPaidEntitlementOutcome(status, profile, 'invisible', minimumExpiry);
        if (outcome === 'confirmed' && profile) {
          clearPendingAccessRecheck(marker);
          setInvisibleNotice('active');
          setView('grid');
          try {
            await fetchUsersData();
          } catch (error) {
            console.warn('Invisibility was confirmed, but the profile list did not refresh:', error);
          }
          return;
        }
        if (outcome === 'pending') alert(t('paymentProcessing'));
      } else if (status === 'pending') {
        alert(GRAM_COPY[lang].gramPending);
      } else if (status !== 'unsupported') {
        alert(t('paymentCancelled'));
      }
    } catch (error) {
      console.error('Invisible invoice error:', error);
      alert(marker || hasPendingPaymentVerification() ? t('paymentProcessing') : t('paymentCancelled'));
    } finally {
      invisiblePurchaseInProgressRef.current = false;
      setIsInvisibleRenewing(false);
    }
  };

  const handleToggleGrid = async () => {
    if (!gridFilterEnabled || !currentUser || invisiblePurchaseInProgressRef.current) return;
    const nextVal = !gridVisible;
    if (!nextVal && !paidUnlocked) {
      const expiry = invisibleExpiry ? new Date(invisibleExpiry).getTime() : 0;
      if (expiry <= Date.now()) {
        await handleRenewInvisibility();
        return;
      }
    }
    try {
      const result = await workerPost('/api/profile', { profile: { grid_visible: nextVal } });
      applyOwnProfile(result.profile);
      if (result.profile?.grid_visible === false) setInvisibleNotice('active');
      else setInvisibleNotice('');
      setView('grid');
      await fetchUsersData(false);
    } catch (error) {
      console.error('Could not update grid visibility:', error);
      alert(error instanceof Error ? error.message : String(error));
    }
  };

  const handleToggleMap = async () => {
    if (!mapModuleEnabled || !currentUser) return;
    const nextVal = !mapVisible;
    try {
      const result = await workerPost('/api/profile', { profile: { map_visible: nextVal } });
      applyOwnProfile(result.profile);
      setView(nextVal ? 'map' : gridFilterEnabled ? 'grid' : 'map');
      if (nextVal) setHasOpenedMap(true);
      await fetchUsersData(nextVal);
    } catch (error) {
      console.error('Could not update map visibility:', error);
      alert(error instanceof Error ? error.message : String(error));
    }
  };

  const handleOpenSwipe = async () => {
    if (!gridFilterEnabled || !currentUser) return;
    if (!hasUploadedMainProfileImage(currentUser.avatar)) {
      alert(t('dailySwipePhotoRequired'));
      return;
    }
    setShowFilterDropdown(false);
    setView('swipe');
    await fetchUsersData(false);
  };

  const handleUpdateSelfField = async (fields: Partial<UserProfile>) => {
    if (!currentUser) return;
    try {
      const result = await workerPost('/api/profile', { profile: fields });
      applyOwnProfile(result.profile);
      if ('hide_age' in fields) {
        if (fields.hide_age === true && result.profile?.hide_age === true) setHideAgeNotice('active');
        else if (fields.hide_age === false && result.profile?.hide_age === false) setHideAgeNotice('');
      }
      await fetchUsersData();
    } catch (error) {
      if ('where_pref' in fields) setWherePref(currentUser.where_pref || null);
      if ('playstyle_pref' in fields) {
        setPlaystylePref(currentUser.playstyle_pref || 'Clean');
        setFilterPlaystyleVal(currentUser.playstyle_pref || null);
      }
      setSelectedProfile((previous) => previous ? { ...previous, ...currentUser } : previous);
      console.error('Could not update profile field:', error);
      alert(error instanceof Error ? error.message : String(error));
    }
  };

  const handleRenewHideAge = async (allowActiveRenewal = false) => {
    if (!currentUser || hideAgePurchaseInProgressRef.current) return;
    const passActive = isPaidEntitlementActive({
      hide_age: hideAge,
      hide_age_expiry: hideAgeExpiry,
    }, 'hideAge');
    if (allowActiveRenewal ? (!passActive || paidUnlocked) : passActive) return;
    if (hasPendingPaymentVerification()) {
      alert(t('paymentProcessing'));
      return;
    }
    const status = await purchaseWithRail('hide_age', t('hideAgePrompt'));
    if (!status) return;
    hideAgePurchaseInProgressRef.current = true;
    setIsHideAgeRenewing(true);
    let marker: PendingAccessRecheck | null = null;
    try {
      const currentExpiry = hideAgeExpiry ? Date.parse(hideAgeExpiry) : 0;
      const minimumExpiry = getMinimumPaidEntitlementExpiry(Date.now(), currentExpiry);
      if (status === 'paid') {
        marker = await persistPendingAccessRecheck({
          accountId: currentUser.id,
          entitlement: 'hideAge',
          minimumExpiry,
        });
        const profile = await waitForPaidProfile((value) =>
          isPaidEntitlementConfirmed('paid', value, 'hideAge', minimumExpiry),
          false,
          marker,
        );
        const outcome = getPaidEntitlementOutcome(status, profile, 'hideAge', minimumExpiry);
        if (outcome === 'confirmed' && profile) {
          clearPendingAccessRecheck(marker);
          setHideAgeNotice('active');
          return;
        }
        if (outcome === 'pending') alert(t('paymentProcessing'));
      } else if (status === 'pending') {
        alert(GRAM_COPY[lang].gramPending);
      } else if (status !== 'unsupported') {
        alert(t('paymentCancelled'));
      }
    } catch (error) {
      console.error('Hide age invoice error:', error);
      alert(marker || hasPendingPaymentVerification() ? t('paymentProcessing') : t('paymentCancelled'));
    } finally {
      hideAgePurchaseInProgressRef.current = false;
      setIsHideAgeRenewing(false);
    }
  };

  const handleHideAgeToggle = async () => {
    if (!currentUser || hideAgePurchaseInProgressRef.current) return;
    const nextHide = !hideAge;
    if (nextHide && !paidUnlocked) {
      const expiry = hideAgeExpiry ? new Date(hideAgeExpiry).getTime() : 0;
      if (expiry <= Date.now()) {
        await handleRenewHideAge();
        return;
      }
    }
    await handleUpdateSelfField({ hide_age: nextHide });
  };

  const handleResetProfile = async () => {
    if (!currentUser) return;
    if (paidUnlocked) { setShowProfileEditModal(true); return; }
    const existingEditExpiry = Date.parse((currentUser as any).edit_profile_expiry || '');
    if ((currentUser as any).edit_profile_pass === true &&
        Number.isFinite(existingEditExpiry) && existingEditExpiry > Date.now()) {
      setShowProfileEditModal(true);
      return;
    }
    if (hasPendingPaymentVerification()) {
      alert(t('paymentProcessing'));
      return;
    }
    const status = await purchaseWithRail('edit_profile', t('unlockPreferencePrompt'));
    if (!status) return;
    let marker: PendingAccessRecheck | null = null;
    try {
      if (status === 'paid') {
        const minimumExpiry = Date.now() + 1;
        marker = await persistPendingAccessRecheck({
          accountId: currentUser.id,
          entitlement: 'editProfile',
          minimumExpiry,
        });
        const profile = await waitForPaidProfile((value) =>
          isPaidEntitlementConfirmed('paid', value, 'editProfile', minimumExpiry),
          false,
          marker,
        );
        if (profile && isPaidEntitlementConfirmed('paid', profile, 'editProfile', minimumExpiry)) {
          clearPendingAccessRecheck(marker);
          setShowProfileEditModal(true);
        } else {
          alert(t('paymentProcessing'));
        }
      } else if (status === 'pending') {
        alert(GRAM_COPY[lang].gramPending);
      } else if (status !== 'unsupported') {
        alert(t('paymentCancelled'));
      }
    } catch (err) {
      console.error('Reset profile invoice error:', err);
      alert(marker ? t('paymentProcessing') : t('paymentCancelled'));
    }
  };

  const handleCardClick = (targetUser: UserProfile) => {
    setShowFilterDropdown(false);
    setInterestFeedback(null);
    setSelectedProfile(targetUser);
    if (currentUser && targetUser.id !== currentUser.id) loadPrivateNote(targetUser.id);
    else { setNoteDraft(''); setShowNoteBox(false); }
    if (view !== 'map' || !currentUser || targetUser.id === currentUser.id) return;
    const now = Date.now();
    if (now - lastMapProfileRefreshAtRef.current < 5_000) return;
    lastMapProfileRefreshAtRef.current = now;
    const refresh = fetchUsersDataRef.current?.(true);
    if (!refresh) return;
    void refresh.then((profiles) => {
      setSelectedProfile((previous) => {
        if (previous?.id !== targetUser.id) return previous;
        const refreshed = profiles?.find((profile) => profile.id === targetUser.id);
        if (!refreshed || typeof refreshed.lat !== 'number' || typeof refreshed.lng !== 'number') {
          return null;
        }
        return { ...previous, ...refreshed };
      });
    });
  };

  const handleStartChat = (targetUser: UserProfile) => {
    if (!checkFilterPass(targetUser)) return;
    if (targetUser.username && /^[A-Za-z0-9_]{5,32}$/.test(targetUser.username)) {
      const chatUrl = `https://t.me/${targetUser.username}`;
      if (window.Telegram?.WebApp?.openTelegramLink) window.Telegram.WebApp.openTelegramLink(chatUrl);
      else window.open(chatUrl, '_blank', 'noopener,noreferrer');
    } else if (/^tg_[0-9]{1,20}$/.test(targetUser.id)) {
      const rawTgId = targetUser.id.replace('tg_', '');
      const profileUrl = `https://t.me/user?id=${rawTgId}`;
      if (window.Telegram?.WebApp?.openTelegramLink) window.Telegram.WebApp.openTelegramLink(profileUrl);
      else window.open(profileUrl, '_blank', 'noopener,noreferrer');
    } else { alert(t('selectedUser').replace('{n}', targetUser.name)); }
    setSelectedProfile(null);
  };

  const passesMandatoryGenderAccess = (user: UserProfile) => {
    if (currentUser && user.id === currentUser.id) return true;
    if (entry.profileMode === 'nearby') {
      return matchesMutualSeekingVisibility(
        currentUser?.gender,
        currentUser?.seeking ?? seeking,
        user.gender,
        user.seeking,
        filterAccessActive || vipEntitlementActive ? effectiveFilterGenderVals : null,
      );
    }
    return matchesEntryGenderAccess(
      entry.profileMode,
      filterAccessActive,
      vipEntitlementActive,
      currentUser?.seeking ?? seeking,
      user.gender,
    );
  };

  const currentUserIsM2MForFilter = currentUser?.gender === 'man' && currentUser?.seeking === 'men';
  const checkFilterPass = (user: UserProfile) => {
    if (!passesMandatoryGenderAccess(user)) return false;
    if (!gridFilterEnabled) return true;
    if (currentUser && user.id === currentUser.id) return true;
    if ((filterAccessActive || hkmoMenOnlyFilterLocked) &&
        !matchesGenderFilter(effectiveFilterGenderVals, user.gender)) return false;
    if (filterAgeOn) { const age = typeof user.age === 'number' ? user.age : calculateAge(user.dob); if (age === null || age < filterAgeMin || age > filterAgeMax) return false; }
    if (filterHeightOn) { if (!matchesHeightFilter(user.height, filterHeightMin, filterHeightMax)) return false; }
    const userIsManSeekingMan = user.gender === 'man' && user.seeking === 'men';
    // Status filter is only offered to non-M2M viewers and only matches
    // the display status; it never affects chat/map/matching eligibility.
    if (!currentUserIsM2MForFilter && filterStatusVal &&
        !matchesStatusFilter(filterStatusVal, user.non_man_mode)) return false;
    if (filterPrefMatcherOn && userIsManSeekingMan) {
      if (!matchesRoleFilter(filterRoleVal, user.role_pref)) return false;
      if (filterSafetyVal && filterSafetyVal !== 'Off') { if (user.safety_pref !== filterSafetyVal) return false; }
      if (!matchesPlaystyleFilter(filterPlaystyleVal, user.playstyle_pref)) return false;
      if (!matchesHowManyFilter(filterHowManyVal, user.how_many_pref)) return false;
      if (filterWhereVal && filterWhereVal !== 'Off') { if (user.where_pref !== filterWhereVal) return false; }
    }
    return true;
  };

  const handleSendInterest = async (targetUser: UserProfile): Promise<boolean> => {
    if (!currentUser || targetUser.id === currentUser.id || !checkFilterPass(targetUser)) return false;
    if (targetUser.interest_state_known !== true) {
      setInterestFeedback({ profileId: targetUser.id, state: 'unavailable' });
      return false;
    }
    const existingCooldown = Date.parse(targetUser.interest_cooldown_until || '');
    if (Number.isFinite(existingCooldown) && existingCooldown > uiClock) {
      setInterestFeedback({ profileId: targetUser.id, state: 'cooldown' });
      return true;
    }
    if (interestSendingTo) return false;

    setInterestSendingTo(targetUser.id);
    setInterestFeedback(null);
    try {
      const result = await workerPostRef.current('/api/profile-interest/send', {
        recipientId: targetUser.id,
      });
      const cooldownUntil = typeof result?.cooldownUntil === 'string' &&
        Number.isFinite(Date.parse(result.cooldownUntil))
        ? result.cooldownUntil
        : null;
      if (!cooldownUntil || (result.status !== 'sent' && result.status !== 'cooldown')) {
        throw new Error('Interest response was invalid.');
      }
      setUsers((previous) => previous.map((user) =>
        user.id === targetUser.id
          ? { ...user, interest_cooldown_until: cooldownUntil, interest_state_known: true }
          : user
      ));
      setSelectedProfile((previous) => previous?.id === targetUser.id
        ? { ...previous, interest_cooldown_until: cooldownUntil, interest_state_known: true }
        : previous
      );
      setInterestFeedback({
        profileId: targetUser.id,
        state: result.status === 'sent' ? 'sent' : 'cooldown',
      });
      return true;
    } catch {
      setInterestFeedback({ profileId: targetUser.id, state: 'failed' });
      return false;
    } finally {
      setInterestSendingTo((previous) => previous === targetUser.id ? null : previous);
    }
  };

  const handleStartKnownReview = async (targetUser: UserProfile): Promise<boolean> => {
    if (
      !currentUser ||
      targetUser.id === currentUser.id ||
      targetUser.known_review_state_known !== true ||
      targetUser.known_reviewed === true ||
      knownResponsePending
    ) return false;
    setKnownRequestFeedback(null);
    setKnownResponseError('');
    setKnownSelfReview({
      reviewId: null,
      target: {
        id: targetUser.id,
        name: targetUser.name || 'Anonymous',
        username: targetUser.username || '',
        avatar: targetUser.avatar || '',
      },
      status: 'confirming',
    });
    return true;
  };

  const markKnownSelfReviewComplete = (
    targetId: string,
    karma: number | null,
  ) => {
    const markReviewed = (profile: UserProfile) =>
      profile.id === targetId
        ? {
          ...profile,
          known_reviewed: true,
          known_review_state_known: true,
          ...(Number.isInteger(karma) ? { karma } : {}),
        }
        : profile;
    setUsers((previous) => previous.map(markReviewed));
    setSelectedProfile((previous) => previous ? markReviewed(previous) : previous);
    setKnownSelfReview(null);
    setKnownRequestFeedback({ profileId: targetId, status: 'sent' });
  };

  const handleKnownSelfReviewResponse = async (
    decision: 'met_yes' | 'met_no' | 'recommended' | 'not_recommended',
  ) => {
    const review = knownSelfReview;
    if (!review || knownResponseLockRef.current) return;
    if (review.status === 'confirming' && !['met_yes', 'met_no'].includes(decision)) return;
    if (review.status === 'awaiting_recommendation' &&
        !['recommended', 'not_recommended'].includes(decision)) return;

    knownResponseLockRef.current = true;
    setKnownResponsePending(true);
    setKnownSendingTo(review.target.id);
    setKnownResponseError('');
    try {
      const result = await workerPostRef.current('/api/known/review/respond', {
        targetId: review.target.id,
        reviewId: review.reviewId,
        decision,
      });
      if (result?.status === 'awaiting_recommendation' &&
          decision === 'met_yes' &&
          typeof result.reviewId === 'string' &&
          /^[0-9a-f-]{36}$/i.test(result.reviewId)) {
        setKnownSelfReview({ ...review, reviewId: result.reviewId, status: 'awaiting_recommendation' });
        return;
      }
      if (result?.status === 'not_met' && decision === 'met_no') {
        markKnownSelfReviewComplete(review.target.id, null);
        return;
      }
      if (
        (result?.status === 'recommended' || result?.status === 'not_recommended') &&
        (decision === 'recommended' || decision === 'not_recommended')
      ) {
        markKnownSelfReviewComplete(
          review.target.id,
          Number.isInteger(result.karma) ? result.karma : null,
        );
        return;
      }
      if (result?.status === 'already_reviewed') {
        markKnownSelfReviewComplete(review.target.id, null);
        return;
      }
      throw new Error('Known self-review response was invalid.');
    } catch {
      setKnownResponseError(DAILY_SWIPE_COPY[lang].knownProfileFailed);
      setKnownRequestFeedback({ profileId: review.target.id, status: 'failed' });
      void refreshPendingKnownRequest().then(() => fetchUsersData());
    } finally {
      knownResponseLockRef.current = false;
      setKnownResponsePending(false);
      setKnownSendingTo(null);
    }
  };

  const handleDismissKnownSelfReview = () => {
    if (knownSelfReview?.status !== 'confirming' || knownResponsePending) return;
    setKnownSelfReview(null);
    setKnownResponseError('');
  };

  const handleDismissPendingKnownRequest = () => {
    if (pendingKnownRequest?.status !== 'pending' || knownResponsePending) return;
    knownPromptDismissedIdRef.current = pendingKnownRequest.requestId;
    setPendingKnownRequest(null);
    setKnownResponseError('');
  };

  const handleKnownResponse = async (
    decision: 'met_yes' | 'met_no' | 'recommended' | 'not_recommended',
  ) => {
    const pending = pendingKnownRequest;
    if (!pending || knownResponseLockRef.current) return;
    knownResponseLockRef.current = true;
    setKnownResponsePending(true);
    setKnownResponseError('');
    try {
      const result = await workerPostRef.current('/api/known/respond', {
        requestId: pending.requestId,
        decision,
      });
      if (result?.status === 'awaiting_recommendation') {
        knownPromptDismissedIdRef.current = null;
        setPendingKnownRequest({ ...pending, status: 'awaiting_recommendation' });
      } else if (
        result?.status === 'declined' ||
        result?.status === 'recommended' ||
        result?.status === 'not_recommended' ||
        result?.status === 'already_resolved'
      ) {
        knownPromptDismissedIdRef.current = null;
        setPendingKnownRequest(null);
        if (result.status === 'recommended' || result.status === 'not_recommended') {
          setUsers((previous) => previous.map((profile) =>
            profile.id === pending.requester.id && Number.isInteger(result.karma)
              ? { ...profile, karma: result.karma }
              : profile
          ));
        }
      } else {
        throw new Error('Known response was invalid.');
      }
    } catch {
      setKnownResponseError(DAILY_SWIPE_COPY[lang].knownResponseFailed);
    } finally {
      knownResponseLockRef.current = false;
      setKnownResponsePending(false);
    }
  };

  const handleOpenExternalApp = (url: string) => {
    // Parse and compare the hostname: a substring check would treat
    // https://t.me.evil.example/ or https://evil.example/t.me as Telegram.
    let isTelegramLink = false;
    try {
      const parsed = new URL(url);
      isTelegramLink = parsed.protocol === 'https:' &&
        (parsed.hostname === 't.me' || parsed.hostname === 'telegram.me');
    } catch {}
    if (isTelegramLink && window.Telegram?.WebApp?.openTelegramLink) window.Telegram.WebApp.openTelegramLink(url);
    else if (window.Telegram?.WebApp?.openLink) window.Telegram.WebApp.openLink(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  };

  // On app load: read ALL existing private notes from Telegram CloudStorage
  // (falling back to localStorage) so each profile card shows its saved note.
  const NOTE_PREFIX = PRIVATE_NOTE_PREFIX;
  useEffect(() => {
    const viewerId = currentUser?.id;
    const hydrate = (k: string, val: string | null | undefined) => {
      const text = parseNotePayload(val);
      if (text === null) return;
      const targetId = parsePrivateNoteTargetId(k, viewerId || '');
      if (!targetId) return;
      setNotesMap((m) => (m[targetId] === text ? m : { ...m, [targetId]: text }));
    };
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(NOTE_PREFIX)) hydrate(k, localStorage.getItem(k));
      }
    } catch {}
    const cs: any = window.Telegram?.WebApp?.CloudStorage;
    if (cs?.getItems) {
      const fetchKeys = (keys: string[]) => {
        const noteKeys = keys.filter((k) => k.startsWith(NOTE_PREFIX));
        if (noteKeys.length) {
          cs.getItems(noteKeys, (err: any, val: any) => { if (!err && val) Object.entries(val).forEach(([k, v]) => hydrate(k, v as string)); });
        }
      };
      try {
        // Discover cloud keys so notes survive a new device / cleared
        // localStorage; fall back to locally known keys when getKeys is absent.
        if (cs.getKeys) {
          cs.getKeys((err: any, keys: any) => {
            if (!err && Array.isArray(keys)) fetchKeys(keys);
            else fetchKeys(Object.keys(localStorage));
          });
        } else {
          fetchKeys(Object.keys(localStorage));
        }
      } catch {}
    } else if (cs?.getItem) {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(NOTE_PREFIX)) cs.getItem(k, (err: any, val: any) => { if (!err) hydrate(k, val); });
        }
      } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  if (!isReady) {
    return <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: '#121212', color: '#ffffff', fontFamily: 'sans-serif' }}><p>{t('loading')}</p></div>;
  }
  if (isLocationDenied) {
    return (
      <main
        role="main"
        aria-labelledby="location-required-title"
        data-testid="screen-location-required"
        style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', minHeight: '100dvh', width: '100%', backgroundColor: '#121212', color: '#ff4d4d', fontFamily: 'sans-serif', padding: '20px', textAlign: 'center', boxSizing: 'border-box' }}
      >
        <h1 id="location-required-title" data-testid="text-location-required" style={{ fontSize: '24px', marginBottom: '16px' }}>
          {t('locationRequired')}
        </h1>
        <p data-testid="text-location-instructions" style={{ fontSize: '16px', color: '#ffffff', maxWidth: '360px', lineHeight: '1.5' }}>
          {t('locationMessage')}
        </p>
        <button
          type="button"
          data-testid="button-location-retry"
          onClick={() => window.location.reload()}
          style={{ marginTop: '20px', minHeight: '44px', padding: '12px 22px', border: 0, borderRadius: '10px', background: '#3b82f6', color: '#fff', font: 'inherit', fontWeight: 700, cursor: 'pointer' }}
        >
          {t('refresh')}
        </button>
      </main>
    );
  }
  if (startupError) {
    return <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '100vh', width: '100vw', backgroundColor: '#121212', color: '#ffffff', fontFamily: 'sans-serif', padding: '20px', textAlign: 'center', boxSizing: 'border-box' }}><h2 style={{ fontSize: '22px', marginBottom: '12px' }}>{t('accessDenied')}</h2><p style={{ maxWidth: '360px', lineHeight: '1.5', color: '#ffb4b4' }}>{startupError}</p><button type="button" onClick={() => window.location.reload()} style={{ marginTop: '20px', padding: '12px 22px', border: 0, borderRadius: '10px', background: '#3b82f6', color: '#fff', font: 'inherit', fontWeight: 700, cursor: 'pointer' }}>{t('refresh')}</button></div>;
  }
  if (isUnderageLocked) {
    return <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '100vh', width: '100vw', backgroundColor: '#121212', color: '#ff4d4d', fontFamily: 'sans-serif', padding: '20px', textAlign: 'center', boxSizing: 'border-box' }}><h2 style={{ fontSize: '24px', marginBottom: '16px' }}>{t('accessDenied')}</h2><p style={{ fontSize: '16px', color: '#ffffff', maxWidth: '360px', lineHeight: '1.5' }}>{t('underageMessage')}</p></div>;
  }

  const noteKeyFor = (targetId: string | undefined) => {
    const viewerId = currentUser?.id || localStorage.getItem('whos_nearby_user_id') || 'anon';
    return buildPrivateNoteKey(viewerId, targetId || '') || '';
  };

  // Private notes are stored ONLY in Telegram CloudStorage (bot-scoped, per-user)
  // with a localStorage cache. They are never written to Supabase.
  // Stored payload: JSON { t: text, x: expiryEpochMs|null } (expiry = 30 days
  // from last save, using the same 30-day window as other subscriptions).
  const NOTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

  const parseNotePayload = (raw: string | null | undefined): string | null => {
    if (!raw) return null;
    try {
      const p = JSON.parse(raw);
      if (p && typeof p.t === 'string') {
        if (p.x && Number(p.x) < Date.now()) return null; // expired
        return (p.t || '').slice(0, 100);
      }
    } catch {}
    return raw.slice(0, 100); // legacy plain-text value
  };

  const loadPrivateNote = (targetId: string | undefined) => {
    if (!targetId || targetId === currentUser?.id) { setNoteDraft(''); setShowNoteBox(false); return; }
    const key = noteKeyFor(targetId);
    const apply = (val: string | null | undefined) => { const text = parseNotePayload(val); if (text !== null) { setNoteDraft(text); setNotesMap((m) => ({ ...m, [targetId]: text })); setShowNoteBox(text.trim().length > 0); } };
    setNoteDraft(notesMap[targetId] || '');
    setShowNoteBox((notesMap[targetId] || '').trim().length > 0);
    try {
      const local = localStorage.getItem(key);
      if (local !== null) apply(local);
    } catch {}
    try {
      const cs = window.Telegram?.WebApp?.CloudStorage;
      cs?.getItem?.(key, (err, val) => { if (!err) apply(val); });
    } catch {}
  };

  const savePrivateNote = (targetId: string | undefined, value: string) => {
    if (!targetId || targetId === currentUser?.id) return;
    const text = (value || '').slice(0, 100);
    setNoteDraft(text);
    setShowNoteBox(text.trim().length > 0);
    setNotesMap((m) => ({ ...m, [targetId]: text }));
    const key = noteKeyFor(targetId);
    const payload = JSON.stringify({ t: text, x: text ? Date.now() + NOTE_TTL_MS : null });
    try { localStorage.setItem(key, payload); } catch {}
    try { window.Telegram?.WebApp?.CloudStorage?.setItem?.(key, payload); } catch {}
  };

  const appendSwipeDirectionToPrivateNote = (
    targetId: string,
    direction: 'left' | 'right',
  ) => {
    let existingNote = notesMap[targetId];
    if (existingNote === undefined) {
      try {
        existingNote = parseNotePayload(localStorage.getItem(noteKeyFor(targetId))) || '';
      } catch {
        existingNote = '';
      }
    }
    const swipeNote = t(direction === 'left' ? 'dailySwipeLeftNote' : 'dailySwipeRightNote');
    const nextNote = `${existingNote.trim()}${existingNote.trim() ? '\n' : ''}${swipeNote}`.slice(-100);
    savePrivateNote(targetId, nextNote);
  };

  const closeAdminEdit = () => {
    if (adminEditSavingRef.current) return;
    adminEditRequestRef.current += 1;
    setAdminEditTarget(null);
    setAdminEditDraft(null);
    setAdminEditTouched(new Set());
    setAdminEditLoading(false);
    setAdminEditError('');
  };

  const updateAdminEditField = <K extends keyof ProfileCompletionValues,>(
    field: K,
    value: ProfileCompletionValues[K],
  ) => {
    setAdminEditDraft((draft) => draft ? { ...draft, [field]: value } : draft);
    setAdminEditTouched((fields) => new Set(fields).add(field));
  };

  const handleOpenAdminEdit = async (requestedTarget?: UserProfile | null) => {
    const target = requestedTarget ?? selectedProfile;
    if (!isAdmin || !target || target.id === currentUser?.id || adminEditSavingRef.current) return;
    const requestId = ++adminEditRequestRef.current;
    setAdminEditTarget(target);
    setAdminEditDraft(null);
    setAdminEditTouched(new Set());
    setAdminEditError('');
    setAdminEditLoading(true);
    try {
      const result = await workerPost('/api/admin/profile', {
        action: 'get',
        target_id: target.id,
      });
      if (requestId !== adminEditRequestRef.current) return;
      if (result?.profile?.id !== target.id) {
        throw new Error('The server did not return the selected profile.');
      }
      setAdminEditDraft(toAdminProfileValues(result.profile));
    } catch (error) {
      if (requestId === adminEditRequestRef.current) {
        setAdminEditError(formatAdminFailure(error, adminProfileActionCopy[lang].adminEditFailed));
      }
    } finally {
      if (requestId === adminEditRequestRef.current) setAdminEditLoading(false);
    }
  };

  const handleSaveAdminEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin || !adminEditTarget || !adminEditDraft || adminEditSavingRef.current) return;

    const updates: Record<string, unknown> = {};
    for (const field of adminEditTouched) {
      const apiField = ADMIN_EDIT_PROFILE_FIELD_MAP[field];
      if (apiField) updates[apiField] = adminEditDraft[field];
    }
    if (Object.keys(updates).length === 0) {
      closeAdminEdit();
      return;
    }

    const targetId = adminEditTarget.id;
    const copy = adminProfileActionCopy[lang];
    adminEditSavingRef.current = true;
    setAdminEditSaving(true);
    setAdminEditError('');
    try {
      const result = await workerPost('/api/admin/profile', {
        action: 'update',
        target_id: targetId,
        profile: updates,
      });
      if (result?.updated !== true || result?.profile?.id !== targetId) {
        throw new Error('The server did not confirm the profile update.');
      }
      setSelectedProfile((profile) =>
        profile?.id === targetId ? { ...profile, ...result.profile } : profile,
      );
      setUsers((profiles) => profiles.map((profile) =>
        profile.id === targetId ? { ...profile, ...result.profile } : profile,
      ));
      adminEditSavingRef.current = false;
      setAdminEditSaving(false);
      closeAdminEdit();
      alert(copy.adminEditDone);
    } catch (error) {
      setAdminEditError(formatAdminFailure(error, copy.adminEditFailed));
    } finally {
      adminEditSavingRef.current = false;
      setAdminEditSaving(false);
    }
  };

  const loadRoles = async () => {
    setRolesLoading(true);
    setRolesLoadError('');
    try {
      const data = await workerPost('/api/roles', { action: 'list' }); workerPost('/api/admin/gifts',{action:'list'}).then((g:any)=>setGiftEvents(g.events||[])).catch(()=>{});
      if (!Array.isArray(data)) throw new Error('Invalid admin/VIP list response');
      const now = Date.now();
      setRoles(data.map((row: { username?: unknown; role?: unknown; expiresAt?: unknown; active?: unknown }) => {
        const username = typeof row?.username === 'string' ? row.username : '';
        const role = typeof row?.role === 'string' ? row.role : '';
        const expiresAt = typeof row?.expiresAt === 'string' ? row.expiresAt : null;
        const expiry = expiresAt ? Date.parse(expiresAt) : NaN;
        const expired = Number.isFinite(expiry) ? expiry <= now : false;
        return {
          username,
          role,
          expiresAt,
          active: typeof row?.active === 'boolean' ? row.active : !expired,
          expired,
        };
      }));
    } catch (error) {
      console.error('Could not load managed roles:', error);
      setRolesLoadError(t('roleUpdateFailed'));
    } finally {
      setRolesLoading(false);
    }
  };

  const loadBlockedAccounts = async () => {
    setBlockedLoading(true);
    setBlockedError('');
    try {
      const data = await workerPost('/api/admin/blocked-accounts', { action: 'list' });
      if (!Array.isArray(data?.blocked)) throw new Error('Invalid blocked accounts response');
      setBlockedAccounts(data.blocked.filter((row: { id?: unknown }) => typeof row?.id === 'string'));
    } catch (error) {
      console.error('Could not load blocked accounts:', error);
      setBlockedError('Could not load blocked accounts.');
    } finally {
      setBlockedLoading(false);
    }
  };

  const handleUnblockAccount = async (id: string) => {
    if (unblockingId) return;
    setUnblockingId(id);
    setBlockedError('');
    try {
      const result = await workerPost('/api/admin/blocked-accounts', {
        action: 'unblock',
        target_id: id.replace(/^tg_/, ''),
      });
      if (result?.unblocked !== true) throw new Error('Unblock was not confirmed');
      setBlockedAccounts((rows) => rows.filter((row) => row.id !== id));
    } catch (error) {
      console.error('Could not unblock account:', error);
      setBlockedError('Unblock failed. The account is still blocked.');
    } finally {
      setUnblockingId(null);
    }
  };

  const loadSpinOddsEditor = async () => {
    setSpinOddsError('');
    setSpinOddsSaved(false);
    try {
      const data = await workerPost('/api/spin/state');
      const odds = Array.isArray(data?.odds) && data.odds.length === DEFAULT_SPIN_ODDS.length ? data.odds : DEFAULT_SPIN_ODDS;
      setSpinOddsDraft(odds.map((o: SpinOddsSlice) => String(o.percent)));
      if (data) setSpinState((prev) => (prev ? { ...prev, odds } : prev));
    } catch (error) {
      console.error('Could not load spin odds:', error);
      setSpinOddsError('Could not load current chances.');
    }
  };

  const handleSaveSpinOdds = async () => {
    if (spinOddsSaving) return;
    const percents = spinOddsDraft.map((v) => Number(v));
    const total = percents.reduce((sum, n) => sum + n, 0);
    if (percents.some((n) => !Number.isFinite(n) || n < 0 || n > 100) || total > 100) {
      setSpinOddsError('Each chance must be 0-100 and the total at most 100%.');
      return;
    }
    setSpinOddsSaving(true);
    setSpinOddsError('');
    setSpinOddsSaved(false);
    try {
      const result = await workerPost('/api/admin/spin-odds', { percents });
      if (result?.ok !== true || !Array.isArray(result.odds)) throw new Error('Save was not confirmed');
      setSpinOddsDraft(result.odds.map((o: SpinOddsSlice) => String(o.percent)));
      setSpinState((prev) => (prev ? { ...prev, odds: result.odds } : prev));
      setSpinOddsSaved(true);
    } catch (error) {
      console.error('Could not save spin odds:', error);
      setSpinOddsError('Save failed. Chances were not changed.');
    } finally {
      setSpinOddsSaving(false);
    }
  };

  const loadAdminPayments = async (
    search = paymentsSearch,
    offset = 0,
    append = false,
  ) => {
    const requestSequence = ++paymentReviewRequestRef.current;
    const viewerId = currentUser?.id;
    if (!viewerId || !isAdmin) return;
    setPaymentsLoading(true);
    setPaymentsError('');
    try {
      const result = await workerPost('/api/admin/payments', {
        action: 'list',
        search,
        offset,
      });
      const page = parsePaymentReviewPage(result);
      if (requestSequence !== paymentReviewRequestRef.current ||
          currentUser?.id !== viewerId ||
          !isAdmin) return;
      setPaymentRecords((current) => {
        if (!append) return page.payments;
        const combined = new Map(current.map((payment) => [payment.paymentId, payment]));
        for (const payment of page.payments) combined.set(payment.paymentId, payment);
        return Array.from(combined.values());
      });
      setPaymentsHasMore(page.hasMore);
    } catch (error) {
      if (requestSequence === paymentReviewRequestRef.current &&
          currentUser?.id === viewerId &&
          isAdmin) {
        console.error('Could not load payment review:', error);
        setPaymentsError(formatAdminFailure(error, paymentReviewCopy[lang].loadError));
      }
    } finally {
      if (requestSequence === paymentReviewRequestRef.current) {
        setPaymentsLoading(false);
      }
    }
  };

  const loadPassPaymentLookup = async (
    search = passLookupSearch,
    searchBy = passLookupSearchBy,
  ) => {
    const requestSequence = ++passPaymentLookupRequestRef.current;
    const viewerId = currentUser?.id;
    const normalizedSearch = search.trim();
    if (!viewerId || !isAdmin || !normalizedSearch) {
      setPassLookupLoading(false);
      setPassLookupResult(null);
      setPassLookupError('');
      return;
    }

    setPassLookupLoading(true);
    setPassLookupError('');
    setPassLookupResult(null);
    try {
      const result = await workerPost('/api/admin/payments', {
        action: 'lookup_pass',
        searchBy,
        search: normalizedSearch,
      });
      const lookup = parsePassPaymentLookup(result);
      if (requestSequence !== passPaymentLookupRequestRef.current ||
          currentUser?.id !== viewerId ||
          !isAdmin) return;
      setPassLookupResult(lookup);
    } catch (error) {
      if (requestSequence === passPaymentLookupRequestRef.current &&
          currentUser?.id === viewerId &&
          isAdmin) {
        console.error('Could not load pass payment lookup:', error);
        setPassLookupError(formatAdminFailure(
          error,
          paymentReviewCopy[lang].loadError,
        ));
      }
    } finally {
      if (requestSequence === passPaymentLookupRequestRef.current) {
        setPassLookupLoading(false);
      }
    }
  };

  const openPaymentReview = () => {
    if (!isAdmin || !currentUser?.id) return;
    setShowAdminMenu(false);
    setShowRolesModal(false);
    setPaymentsSearch('');
    setPaymentRecords([]);
    setPaymentsHasMore(false);
    setPaymentsError('');
    setPassLookupSearch('');
    setPassLookupSearchBy('telegram_id');
    setPassLookupLoading(false);
    setPassLookupError('');
    setPassLookupResult(null);
    passPaymentLookupRequestRef.current += 1;
    setShowPaymentReview(true);
    void loadAdminPayments('', 0, false);
  };

  const closePaymentReview = () => {
    resetPaymentReviewState();
  };

  const handleAddRole = async () => {
    const uname = newRoleUsername.trim().toLowerCase().replace(/^@/, '');
    if (!uname) return;
    if (uname === 'mileschan852') { alert(t('ownerImmutable')); return; }
    try {
      await workerPost('/api/roles', {
        action: 'add',
        username: uname,
        role: newRole,
        duration: newRole === 'vip' ? newRoleDuration : 'none',
      });
      setNewRoleUsername('');
      await loadRoles();
    } catch (e) { console.error(e); alert(formatAdminFailure(e, t('roleUpdateFailed'))); }
  };

  const handleRemoveRole = async (username: string) => {
    if (username.toLowerCase() === 'mileschan852') { alert(t('ownerImmutable')); return; }
    try {
      await workerPost('/api/roles', { action: 'remove', username });
      await loadRoles();
    } catch (e) { console.error(e); alert(formatAdminFailure(e, t('roleUpdateFailed'))); }
  };

  const handleAcknowledgeRewards = async () => {
    const notice = rewardNotice;
    if (!notice || notice.profileUpdateOfferAt || notice.giftCampaigns.some(g=>g.kind==='edit_profile') || vipGrantAcknowledgementLockRef.current) return;
    vipGrantAcknowledgementLockRef.current = true;
    setVipGrantAcknowledging(true);
    setVipGrantAcknowledgementError('');
    try {
      if(notice.giftCampaigns?.length){ const claim=await workerPost('/api/gifts/claim',{campaignIds:notice.giftCampaigns.map(g=>g.id)}); if(claim?.results?.some((r:any)=>r.ok&&r.kind==='edit_profile')) setProfileUpdateOfferAt(new Date().toISOString()); }
      await workerPost('/api/rewards/ack', {
        vipGrantIds: notice.vipGrants.map(({ id }) => id),
      });
      setRewardNotice(null);
    } catch (error) {
      console.error('Reward acknowledgement failed:', error);
      setVipGrantAcknowledgementError(vipGrantCopy[lang].popupAckFailed);
    } finally {
      vipGrantAcknowledgementLockRef.current = false;
      setVipGrantAcknowledging(false);
    }
  };

  const handleSaveFlyingPrice = async () => {
    const price = Number(flyingPriceDraft);
    if (!Number.isSafeInteger(price) || price < 0 || price > 10_000) {
      showFlyingMessageNotice('Price must be between 0 and 10000 Stars.');
      return;
    }
    setSavingFlyingPrice(true);
    try {
      const result = await workerPost('/api/admin/flying-message-price', { starsPrice: price });
      setFlyingMessagePrice(result.starsPrice);
      setFlyingPriceDraft(String(result.starsPrice));
      setShowFlyingPriceEditor(false);
      setShowAdminMenu(false);
      showFlyingMessageNotice('');
    } catch (error) {
      showFlyingMessageNotice(formatAdminFailure(error, 'Price could not be saved.'));
    } finally {
      setSavingFlyingPrice(false);
    }
  };

  const handleSaveMapPartyPrice = async () => {
    const price = Number(mapPartyPriceDraft);
    if (!Number.isSafeInteger(price) || price < 0 || price > 10_000) {
      window.alert('Price must be between 0 and 10000 Stars.');
      return;
    }
    setSavingMapPartyPrice(true);
    try {
      const result = await workerPost('/api/admin/map-party-price', { starsPrice: price });
      setMapPartyPostPrice(result.starsPrice);
      setMapPartyPriceDraft(String(result.starsPrice));
      setShowMapPartyPriceEditor(false);
      setShowAdminMenu(false);
    } catch (error) {
      window.alert(formatAdminFailure(error, 'Party posting price could not be saved.'));
    } finally {
      setSavingMapPartyPrice(false);
    }
  };

  // Admin gift: a dialog rather than a prompt, because the audience is now a
  // slice and two dropdowns are clearer than a sentence to parse. The gift is
  // announced in the app and in every linked chat, because a gift nobody
  // notices is a gift nobody spends.
  const handleGiftSpinsSubmit = async () => {
    const copy = GIFT_SPIN_COPY[lang];
    const chances = Number(giftSpinAmount);
    const recipients = giftSpinRecipients.trim() === '' ? 0 : Number(giftSpinRecipients);
    if (!Number.isSafeInteger(chances) || chances < 1 || chances > 1000) {
      setGiftSpinError(copy.invalid);
      return;
    }
    if (!Number.isSafeInteger(recipients) || recipients < 0 || recipients > 100000) {
      setGiftSpinError(copy.invalid);
      return;
    }
    setGiftSpinError('');
    setGiftSpinSaving(true);
    try {
      await workerPost('/api/admin/gifts', {
        kind: giftKind, amount: chances, cap: recipients,
        durationDays: Number(giftDuration), username: giftUsername.trim(),
      });
      setShowGiftSpinDialog(false);
      setShowAdminMenu(false);
      let done = `Gift created. Users who log in within ${giftDuration} day(s) see a popup; closing it claims it${recipients?` (first ${recipients})`:' (all users)'}${giftUsername.trim()?` for @${giftUsername.trim().replace(/^@/,'')}`:''}.`;
      window.alert(done);
      void refreshSpinStateRef.current?.().catch(() => {});
    } catch (e) {
      console.error(e);
      setGiftSpinError(formatAdminFailure(e, t('resetFailed')));
    } finally {
      setGiftSpinSaving(false);
    }
  };

  // What the UI actually uses. Falls back to the entry config so a settings
  // lookup outage never leaves the chat button dead.
  const effectiveDestinations = appDestinations ?? {
    channelUrl: entry.chatUrl,
    chatUrl: entry.chatUrl,
    notifyChannel: '',
  };

  const handleSaveAppSetting = async (name: 'channel_url' | 'chat_url' | 'notify_channel', value: string) => {
    setSettingsError('');
    setSettingsNotice('');
    setSettingsSaving(true);
    try {
      const result = await workerPost('/api/admin/settings', { name, value });
      const next = {
        channelUrl: typeof result?.channelUrl === 'string' ? result.channelUrl : effectiveDestinations.channelUrl,
        chatUrl: typeof result?.chatUrl === 'string' ? result.chatUrl : effectiveDestinations.chatUrl,
        notifyChannel: typeof result?.notifyChannel === 'string' ? result.notifyChannel : effectiveDestinations.notifyChannel,
      };
      setAppDestinations(next);
      setSettingsDraft(next);
      setSettingsNotice(APP_SETTINGS_COPY[lang].saved);
    } catch (error) {
      setSettingsError(formatAdminFailure(error, APP_SETTINGS_COPY[lang].failed));
    } finally {
      setSettingsSaving(false);
    }
  };


  const filterSubStatusInfo = (() => {
    if (filterSubscriptionActive) return { label: t('subscribedUntil').replace('{d}', new Date(filterSubUntil).toLocaleDateString()), color: '#4ade80' };
    if (filterSubUntil > 0) return { label: t('expired'), color: '#e11d48' };
    if (!paidUnlocked) return { label: t('unsubscribed'), color: '#888' };
    return { label: t('expired'), color: '#e11d48' };
  })();
  const paidFeatureNoticeCopy = PAID_FEATURE_NOTICE_COPY[lang];
  const hideAgeNoticeDate = hideAgeExpiry && Date.parse(hideAgeExpiry) > Date.now()
    ? new Date(hideAgeExpiry).toLocaleDateString()
    : null;
  const invisibleNoticeDate = invisibleExpiry && Date.parse(invisibleExpiry) > Date.now()
    ? new Date(invisibleExpiry).toLocaleDateString()
    : null;
  const hideAgeNoticeMessage = hideAgeNotice === 'ended'
    ? paidFeatureNoticeCopy.hideAgeEnded
    : hideAgeNoticeDate
      ? paidFeatureNoticeCopy.hideAgeActive.replace('{date}', hideAgeNoticeDate)
      : paidFeatureNoticeCopy.hideAgeActiveNoExpiry;
  const invisibleNoticeMessage = invisibleNotice === 'ended'
    ? paidFeatureNoticeCopy.invisibleEnded
    : invisibleNoticeDate
      ? paidFeatureNoticeCopy.invisibleActive.replace('{date}', invisibleNoticeDate)
      : paidFeatureNoticeCopy.invisibleActiveNoExpiry;

  const isViewingSelf = selectedProfile ? (currentUser && selectedProfile.id === currentUser.id) : false;
  const activeProfile = selectedProfile;
  const genderEligibleUsers = users.filter(passesMandatoryGenderAccess);
  const gridFilteredUsers = gridFilterEnabled
    ? filterProfilesByMatchVisibility(genderEligibleUsers, hideNonMatchingUsers, checkFilterPass)
    : [];
  // Self is excluded from the shared list; your own pin is rendered separately
  // at your live GPS location and is visible ONLY to you (greyed out only when
  // actually invisible, i.e. grid toggle off - NOT when the map toggle is off).
  const mapCandidates = users.filter((user) =>
    user.id !== currentUser?.id &&
    passesMandatoryGenderAccess(user) &&
    resolveMapVisibility(user.map_visible, user.grid_visible, user.invisible_expiry)
  );
  const mapFilteredUsers = gridFilterEnabled
    ? filterProfilesByMatchVisibility(mapCandidates, hideNonMatchingUsers, checkFilterPass)
    : mapCandidates;
  const dailySwipeUsers = gridFilterEnabled
    ? genderEligibleUsers.filter((user) =>
        user.id !== currentUser?.id &&
        resolveGridVisibility(user.grid_visible, user.invisible_expiry) &&
        hasUploadedMainProfileImage(user.avatar) &&
        user.known_review_state_known === true &&
        user.known_reviewed !== true &&
        checkFilterPass(user),
      )
    : [];
  const hasDiscoveryModule = gridFilterEnabled || mapModuleEnabled;
  const discoveryProfiles = gridFilterEnabled ? gridFilteredUsers : mapFilteredUsers;
  // Who is actually around, not how many profiles exist. The status bar shows
  // this, and the header no longer carries a total-count suffix.
  const onlineUserCount = countOnlineUsers(discoveryProfiles, uiClock);
  const currentUserIsM2M = currentUser?.gender === 'man' && currentUser?.seeking === 'men';
  const targetIsManSeekingMan = activeProfile?.gender === 'man' && activeProfile?.seeking === 'men';
  const passesFilterForActive = activeProfile ? checkFilterPass(activeProfile) : true;
  const profileInterestCopy = PROFILE_INTEREST_COPY[lang];
  const activeInterestCooldownUntil = activeProfile?.interest_cooldown_until
    ? Date.parse(activeProfile.interest_cooldown_until)
    : NaN;
  const activeInterestCoolingDown = Number.isFinite(activeInterestCooldownUntil) &&
    activeInterestCooldownUntil > uiClock;
  const activeInterestCountdown = activeInterestCoolingDown
    ? formatProfileInterestCountdown(activeInterestCooldownUntil - uiClock)
    : '';
  const activeInterestButtonText = interestSendingTo === activeProfile?.id
    ? profileInterestCopy.sending
    : activeInterestCoolingDown
      ? `${profileInterestCopy.send} · ${activeInterestCountdown}`
      : profileInterestCopy.send;
  const activeInterestAccessibleLabel = activeProfile?.interest_state_known !== true
    ? profileInterestCopy.unavailable
    : activeInterestCoolingDown
      ? `${profileInterestCopy.cooldown} ${activeInterestCountdown}`
      : interestSendingTo === activeProfile?.id
        ? profileInterestCopy.sending
        : profileInterestCopy.send;
  const activeInterestFeedbackMessage = activeProfile && interestFeedback?.profileId === activeProfile.id
    ? profileInterestCopy[interestFeedback.state]
    : '';
  const activeInterestStatusMessage = activeInterestFeedbackMessage ||
    (activeProfile?.interest_state_known !== true
      ? profileInterestCopy.unavailable
      : activeInterestCoolingDown
        ? profileInterestCopy.cooldown
        : '');
  const flyingMessageWaitSeconds = Math.max(0, Math.ceil((flyingCooldownUntil - cooldownClock) / 1000));
  const flyingCopy = flyingMessageCopy[lang];
  // The disc shows the same slice list the server rolls from. Before the first
  // state response it renders the published odds rather than an empty wheel.
  const spinOdds: SpinOddsSlice[] = spinState?.odds?.length
    ? spinState.odds
    : DEFAULT_SPIN_ODDS;
  const flyingComposerStatus = flyingMessageNotice || (
    flyingMessageWaitSeconds > 0
      ? flyingCopy.cooldown.replace('{seconds}', String(flyingMessageWaitSeconds))
      : ''
  );
  const activePaymentMarker = pendingAccessRecheck &&
    pendingAccessRecheck.accountId === currentUser?.id
      ? pendingAccessRecheck
      : null;
  const paymentCheckPending = currentUser?.id
    ? hasPendingPaymentVerification(currentUser.id)
    : false;
  const paymentRecheckPhase = getPendingAccessRecheckPhase(
    activePaymentMarker,
    currentUser?.id,
    Date.now(),
  );
  const paymentRetryAvailable = paymentRecheckPhase === 'retry';
  const paymentRecheckMessage = activePaymentMarker && paymentRecheckPhase
    ? PAYMENT_RECHECK_COPY[lang][paymentRetryAvailable ? 'pending' : 'checking'].replace(
      '{entitlement}',
      PAYMENT_RECHECK_ENTITLEMENT_COPY[lang][activePaymentMarker.entitlement],
    )
    : '';

  const appShellStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    width: '100vw',
    backgroundColor: '#121212',
    color: '#ffffff',
    fontFamily: 'sans-serif',
    overflow: 'hidden',
  };
  const rewardNoticeItems = rewardNotice
    ? [
        ...rewardNotice.vipGrants.map((grant) => {
          const until = grant.expiresAt
            ? ` ${vipGrantCopy[lang].vipGrantUntil.replace('{d}', new Date(grant.expiresAt).toLocaleDateString())}`
            : ` · ${vipGrantCopy[lang].vipGrantNoExpiry}`;
          return `${vipGrantCopy[lang].rewardVipGrant}${until}`;
        }),
        rewardNotice.profileUpdateOfferAt ? vipGrantCopy[lang].rewardProfileUpdate : null,
        ...rewardNotice.giftCampaigns.map(g=>g.kind==='tickets'?`${g.amount} ticket(s) — close to claim`:g.kind==='vip'?`VIP ${g.durationDays} day(s) — close to claim`:'Free edit profile — Accept to edit, Decline to forfeit'),
      ].filter((item): item is string => Boolean(item))
    : [];

  const profileCompletionView = (
    <Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#121212',
            color: '#fff',
          }}
        >
          {t('loading')}
        </div>
      }
    >
      <ProfileCompletionModule
        entry={entry}
        isCompletionFlow={showProfileSetup && !showProfileEditModal}
        language={lang}
        missingFields={profileCompletionMissingFields}
        values={{
          dob,
          gender,
          seeking,
          height,
          weight,
          rolePref,
          safetyPref,
          playstylePref,
          howManyPref,
          wherePref,
          nonManMode,
        }}
        onChange={{
          dob: setDob,
          gender: setGender,
          seeking: setSeeking,
          height: setHeight,
          weight: setWeight,
          rolePref: setRolePref,
          safetyPref: setSafetyPref,
          playstylePref: setPlaystylePref,
          howManyPref: setHowManyPref,
          wherePref: setWherePref,
          nonManMode: setNonManMode,
        }}
        onSubmit={handleSaveInitialProfile}
        onClose={() => setShowProfileEditModal(false)}
        showCloseButton={showProfileEditModal}
        errorMessage={errorMessage}
        heightOptions={heightOptions}
        weightOptions={weightOptions}
        t={t}
        onCycleRole={() => {
          const nextValue = cycleNext(rolePref, PROFILE_ROLE_CYCLE_OPTIONS);
          setRolePref(nextValue);
          return nextValue;
        }}
        onCycleSafety={() => {
          const nextValue = cycleNext(safetyPref, PROFILE_SAFETY_CYCLE_OPTIONS);
          setSafetyPref(nextValue);
          return nextValue;
        }}
        onCyclePlaystyle={() => {
          const nextValue = cycleNext(playstylePref, PROFILE_PLAYSTYLE_CYCLE_OPTIONS);
          setPlaystylePref(nextValue);
          return nextValue;
        }}
        onCycleHowMany={() => {
          const nextValue = cycleNext(howManyPref, PROFILE_HOW_MANY_CYCLE_OPTIONS);
          setHowManyPref(nextValue);
          return nextValue;
        }}
        onCycleWhere={() => {
          const nextValue = cycleWhere(wherePref, PROFILE_WHERE_CYCLE_OPTIONS);
          setWherePref(nextValue);
          return nextValue;
        }}
      />
    </Suspense>
  );

  const knownCopy = DAILY_SWIPE_COPY[lang];
  const knownSelfReviewRequiresLock = knownSelfReview?.status === 'awaiting_recommendation';
  const knownReviewSubject = knownSelfReview?.target || pendingKnownRequest?.requester;
  const knownRequestRequiresLock =
    knownRequestCheckFailed ||
    knownSelfReviewRequiresLock ||
    pendingKnownRequest?.status === 'awaiting_recommendation';
  const knownButtonStyle: React.CSSProperties = {
    minHeight: '48px',
    padding: '10px 16px',
    border: '1px solid #4b5563',
    borderRadius: '10px',
    background: '#2563eb',
    color: '#fff',
    font: 'inherit',
    fontWeight: 700,
    cursor: knownResponsePending ? 'wait' : 'pointer',
  };
  const knownBlockingOverlay = knownRequestCheckFailed || pendingKnownRequest || knownSelfReview ? (
    <div
      role="dialog"
      aria-modal={knownRequestRequiresLock ? 'true' : 'false'}
      aria-labelledby="known-request-title"
      data-testid="known-request-blocking-dialog"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (knownSelfReview?.status === 'confirming') handleDismissKnownSelfReview();
          else if (pendingKnownRequest?.status === 'pending') handleDismissPendingKnownRequest();
          return;
        }
        if (!knownRequestRequiresLock) return;
        if (event.key !== 'Tab') return;
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )];
        if (!controls.length) {
          event.preventDefault();
          return;
        }
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 20000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        background: knownRequestRequiresLock ? '#121212' : 'rgba(0, 0, 0, 0.62)',
        color: '#fff',
        fontFamily: 'sans-serif',
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && knownSelfReview?.status === 'confirming') {
          handleDismissKnownSelfReview();
        } else if (event.target === event.currentTarget && pendingKnownRequest?.status === 'pending') {
          handleDismissPendingKnownRequest();
        }
      }}
    >
      <section
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '14px',
          width: 'min(100%, 420px)',
          maxHeight: '90dvh',
          overflowY: 'auto',
          padding: '24px',
          border: '1px solid #444',
          borderRadius: '18px',
          background: '#1e1e1e',
          textAlign: 'center',
        }}
      >
        <h1 id="known-request-title" style={{ margin: 0, fontSize: '22px' }}>
          {knownRequestCheckFailed
            ? knownCopy.known
            : knownSelfReview?.status === 'awaiting_recommendation' ||
                pendingKnownRequest?.status === 'awaiting_recommendation'
              ? knownCopy.knownRecommendationTitle
              : knownCopy.knownQuestionTitle}
        </h1>
        {knownRequestCheckFailed ? (
          <>
            <p style={{ margin: 0, color: '#fca5a5', lineHeight: 1.5 }}>{knownCopy.knownCheckFailed}</p>
            <button
              ref={knownPromptFocusRef}
              type="button"
              data-testid="known-request-retry"
              onClick={() => { void refreshPendingKnownRequest(); }}
              style={knownButtonStyle}
            >
              {t('refresh')}
            </button>
          </>
        ) : knownSelfReview || pendingKnownRequest ? (
          <>
            {knownReviewSubject?.avatar ? (
              <img
                src={knownReviewSubject.avatar}
                alt={knownReviewSubject.name}
                style={{
                  width: 'min(64vw, 240px)',
                  height: 'min(64vw, 240px)',
                  objectFit: 'cover',
                  borderRadius: '16px',
                }}
              />
            ) : (
              <div
                aria-hidden="true"
                style={{
                  width: '120px',
                  height: '120px',
                  display: 'grid',
                  placeItems: 'center',
                  borderRadius: '50%',
                  background: '#374151',
                  fontSize: '40px',
                  fontWeight: 700,
                }}
              >
                {knownReviewSubject?.name.slice(0, 1).toUpperCase() || '?'}
              </div>
            )}
            <strong style={{ fontSize: '19px' }}>
              {knownReviewSubject?.name || 'Anonymous'}
              {knownReviewSubject?.username
                ? ` · @${knownReviewSubject.username.replace(/^@/, '')}`
                : ''}
            </strong>
            <p style={{ margin: 0, color: '#d1d5db', lineHeight: 1.5 }}>
              {knownSelfReview?.status === 'confirming'
                ? knownCopy.knownQuestionBody
                : knownSelfReview?.status === 'awaiting_recommendation' ||
                    pendingKnownRequest?.status === 'awaiting_recommendation'
                  ? knownCopy.knownRecommendationTitle
                  : knownCopy.knownQuestionBody}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px', width: '100%' }}>
              {knownSelfReview?.status === 'confirming' ? (
                <>
                  <button
                    ref={knownPromptFocusRef}
                    type="button"
                    data-testid="known-self-review-met-yes"
                    disabled={knownResponsePending}
                    onClick={() => { void handleKnownSelfReviewResponse('met_yes'); }}
                    style={knownButtonStyle}
                  >
                    {knownCopy.knownYes}
                  </button>
                  <button
                    type="button"
                    data-testid="known-self-review-met-no"
                    disabled={knownResponsePending}
                    onClick={() => { void handleKnownSelfReviewResponse('met_no'); }}
                    style={{ ...knownButtonStyle, background: '#374151' }}
                  >
                    {knownCopy.knownNo}
                  </button>
                </>
              ) : knownSelfReview?.status === 'awaiting_recommendation' ? (
                <>
                  <button
                    ref={knownPromptFocusRef}
                    type="button"
                    data-testid="known-self-review-recommend"
                    disabled={knownResponsePending}
                    onClick={() => { void handleKnownSelfReviewResponse('recommended'); }}
                    style={knownButtonStyle}
                  >
                    {knownCopy.knownRecommended}
                  </button>
                  <button
                    type="button"
                    data-testid="known-self-review-not-recommend"
                    disabled={knownResponsePending}
                    onClick={() => { void handleKnownSelfReviewResponse('not_recommended'); }}
                    style={{ ...knownButtonStyle, background: '#374151' }}
                  >
                    {knownCopy.knownNotRecommended}
                  </button>
                </>
              ) : pendingKnownRequest?.status === 'pending' ? (
                <>
                  <button
                    ref={knownPromptFocusRef}
                    type="button"
                    data-testid="known-request-yes"
                    disabled={knownResponsePending}
                    onClick={() => { void handleKnownResponse('met_yes'); }}
                    style={knownButtonStyle}
                  >
                    {knownCopy.knownYes}
                  </button>
                  <button
                    type="button"
                    data-testid="known-request-no"
                    disabled={knownResponsePending}
                    onClick={() => { void handleKnownResponse('met_no'); }}
                    style={{ ...knownButtonStyle, background: '#374151' }}
                  >
                    {knownCopy.knownNo}
                  </button>
                </>
              ) : pendingKnownRequest ? (
                <>
                  <button
                    ref={knownPromptFocusRef}
                    type="button"
                    data-testid="known-request-recommend"
                    disabled={knownResponsePending}
                    onClick={() => { void handleKnownResponse('recommended'); }}
                    style={knownButtonStyle}
                  >
                    {knownCopy.knownRecommended}
                  </button>
                  <button
                    type="button"
                    data-testid="known-request-not-recommend"
                    disabled={knownResponsePending}
                    onClick={() => { void handleKnownResponse('not_recommended'); }}
                    style={{ ...knownButtonStyle, background: '#374151' }}
                  >
                    {knownCopy.knownNotRecommended}
                  </button>
                </>
              ) : null}
            </div>
            {(knownSelfReview?.status === 'confirming' || pendingKnownRequest?.status === 'pending') && (
              <button
                type="button"
                data-testid="known-request-later"
                disabled={knownResponsePending}
                onClick={knownSelfReview?.status === 'confirming'
                  ? handleDismissKnownSelfReview
                  : handleDismissPendingKnownRequest}
                style={{ ...knownButtonStyle, width: '100%', background: '#374151' }}
              >
                {knownCopy.knownLater}
              </button>
            )}
            {knownResponsePending && <p role="status" style={{ margin: 0 }}>{knownCopy.knownSubmitting}</p>}
            {knownResponseError && <p role="alert" style={{ margin: 0, color: '#fca5a5' }}>{knownResponseError}</p>}
          </>
        ) : null}
      </section>
    </div>
  ) : null;

  if (showProfileSetup && !showProfileEditModal) {
    return <div style={appShellStyle}>{profileCompletionView}{knownBlockingOverlay}</div>;
  }

  const roleFilterActive = Boolean(filterRoleVal && filterRoleVal !== 'Off');
  // "Off" and null both mean no role filter, and that state is labelled Slut:
  // the Slut role is the unfiltered one, so a separate Off button would be the
  // same control twice.
  const roleFilterLabel = !roleFilterActive
    ? FILTER_CYCLE_COPY[lang].roleOffOff
    : formatTagText(t(filterRoleVal as string));

  return (
    <div style={appShellStyle}>

      {showProfileEditModal && profileCompletionView}

      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 16px', height: '60px', minHeight: '60px', backgroundColor: '#1e1e1e', borderBottom: '1px solid #333', zIndex: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#007bff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
          <h1 style={{ fontSize: '18px', margin: 0, fontWeight: 'bold' }}>
            {entry.useConfiguredLabelForHeader ? entry.label : t('whosNearby')}
          </h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', position: 'relative' }}>
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              data-testid="button-language"
              aria-label={LANG_MENU_LABELS[lang].aria}
              aria-haspopup="listbox"
              aria-expanded={showLangMenu}
              title={LANG_MENU_LABELS[lang].aria}
              onClick={() => {
                setShowFilterDropdown(false);
                setShowLangMenu((open) => !open);
              }}
              style={{ height: '36px', padding: '0 8px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '4px', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: 700 }}
            >
              <span aria-hidden="true">🌐</span>
              <span>{lang === 'zh-CN' ? '简' : lang === 'zh-TW' ? '繁' : lang === 'ja' ? '日' : lang === 'ko' ? '한' : lang === 'ru' ? 'Ру' : 'EN'}</span>
            </button>
            {showLangMenu && (
              <div
                role="listbox"
                aria-label={LANG_MENU_LABELS[lang].aria}
                data-testid="menu-language"
                style={{ position: 'absolute', top: '42px', right: 0, zIndex: 40, minWidth: '150px', backgroundColor: '#1e1e1e', border: '1px solid #444', borderRadius: '6px', overflow: 'hidden', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}
              >
                {SUPPORTED_LANGS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="option"
                    aria-selected={lang === option}
                    data-testid={`button-language-${option}`}
                    onClick={() => {
                      setLang(option);
                      storeLang(option);
                      setShowLangMenu(false);
                    }}
                    style={{ display: 'block', width: '100%', padding: '10px 12px', textAlign: 'left', background: lang === option ? '#2563eb' : 'transparent', border: 'none', borderBottom: '1px solid #2f2f2f', color: '#fff', fontSize: '13px', cursor: 'pointer' }}
                  >
                    {LANG_MENU_LABELS[option].name}
                  </button>
                ))}
              </div>
            )}
          </div>
          {gridFilterEnabled && (
            <button
              type="button"
              aria-label={SCREEN_HELP_COPY[lang].open}
              data-testid="button-screen-help"
              title={SCREEN_HELP_COPY[lang].open}
              onClick={() => {
                setShowFilterDropdown(false);
                setShowScreenHelp(true);
              }}
              style={{ width: '36px', height: '36px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '4px', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', fontWeight: 700, lineHeight: 1 }}
            >
              <span aria-hidden="true">?</span>
            </button>
          )}
          {gridFilterEnabled && (
            <GridFilterModule
              open={showFilterDropdown}
              title={t('filter')}
              onToggle={handleToggleFilterDropdown}
            >
            <div style={{ position: 'absolute', top: '44px', right: '0', zIndex: 2000, backgroundColor: '#1e1e1e', border: '1px solid #444', borderRadius: '8px', padding: '12px', width: '280px', boxShadow: '0 6px 20px rgba(0,0,0,0.6)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>{t('filterUsers')}<span style={{ fontSize: '11px', fontWeight: 'normal', color: isAdmin ? '#4ade80' : isVip || temporaryVipActive ? '#f5c518' : globalVipActive ? '#f5c518' : filterSubStatusInfo.color }}>{isAdmin ? t('admin') : isVip ? t('vipUnlimited') : temporaryVipActive ? `${t('vip')} · ${t('expires')} ${new Date(vipExpiry as string).toLocaleDateString()}` : globalVipActive ? `${t('vip')} · ${t('expires')} ${new Date(globalVipUntil).toLocaleDateString()}` : `${filterSubStatusInfo.label}${filterSubscriptionActive ? ` · ${t('expires')} ${new Date(filterSubUntil).toLocaleDateString()}` : ''}`}</span></div>
               {hkmoMenOnlyFilterLocked && (
                 <div
                   role="note"
                   data-testid="hkmo-men-only-filter-lock"
                   style={{
                     borderTop: '1px solid #333',
                     paddingTop: '8px',
                     color: '#93c5fd',
                     fontSize: '11px',
                     lineHeight: 1.4,
                   }}
                 >
                   {FILTER_UI_COPY[lang].hkmoMenOnly}
                 </div>
               )}
              {canUseHideNonMatching && (
                <div style={{ borderTop: '1px solid #333', paddingTop: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onClick={() => handleToggleFilterItem('hideNonMatching')}>
                    <input type="checkbox" checked={hideNonMatchingUsers} readOnly style={{ width: '16px', height: '16px', accentColor: '#007bff', cursor: 'pointer' }} />
                    <span style={{ fontSize: '13px', color: '#fff', fontWeight: 'bold' }}>{FILTER_UI_COPY[lang].hideNonMatching}</span>
                  </div>
                </div>
              )}
              {filterAccessActive ? (
                <>
              <div role="group" aria-label={hkmoMenOnlyFilterLocked ? FILTER_UI_COPY[lang].hkmoMenOnly : `${t('men')} / ${t('women')}`} style={{ borderTop: '1px solid #333', paddingTop: '10px' }}>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {(['man', 'woman'] as const).map((genderValue) => {
                    const selected = effectiveFilterGenderVals.includes(genderValue);
                    return (
                      <button
                        key={genderValue}
                        type="button"
                        data-testid={`button-filter-gender-${genderValue}`}
                        disabled={hkmoMenOnlyFilterLocked}
                        aria-pressed={selected}
                        onClick={() => { void handleToggleFilterGender(genderValue); }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: '8px 4px',
                          backgroundColor: selected ? '#2563eb' : '#2a2a2a',
                          color: '#fff',
                          border: selected ? '1px solid #2563eb' : '1px solid #444',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: 'bold',
                          cursor: hkmoMenOnlyFilterLocked ? 'not-allowed' : 'pointer',
                          opacity: selected ? 1 : hkmoMenOnlyFilterLocked ? 0.5 : 0.72,
                        }}
                      >
                        {genderValue === 'man' ? t('men') : t('women')}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ borderTop: '1px solid #333', paddingTop: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onClick={() => handleToggleFilterItem('age')}>
                  <input type="checkbox" checked={filterAgeOn} onChange={() => {}} style={{ width: '16px', height: '16px', accentColor: '#007bff', cursor: 'pointer' }} />
                  <span style={{ fontSize: '13px', color: '#fff', fontWeight: 'bold' }}>{t('ageRange')}</span>
                </div>
                {filterAgeOn && (<div style={{ marginTop: '8px', padding: '0 4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#aaa', marginBottom: '2px' }}><span>{filterAgeMin}</span><span>{filterAgeMax}</span></div>
                  <input type="range" min={18} max={80} value={filterAgeMin} onChange={(e) => { const v = Number(e.target.value); if (v <= filterAgeMax) handleAgeRangeChange(v, filterAgeMax); }} style={{ width: '100%', accentColor: '#007bff' }} />
                  <input type="range" min={18} max={80} value={filterAgeMax} onChange={(e) => { const v = Number(e.target.value); if (v >= filterAgeMin) handleAgeRangeChange(filterAgeMin, v); }} style={{ width: '100%', accentColor: '#007bff', marginTop: '-8px' }} />
                </div>)}
              </div>
              <div style={{ borderTop: '1px solid #333', paddingTop: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onClick={() => handleToggleFilterItem('height')}>
                  <input type="checkbox" checked={filterHeightOn} onChange={() => {}} style={{ width: '16px', height: '16px', accentColor: '#007bff', cursor: 'pointer' }} />
                  <span style={{ fontSize: '13px', color: '#fff', fontWeight: 'bold' }}>{t('height')}</span>
                </div>
                {filterHeightOn && (<div style={{ marginTop: '8px', padding: '0 4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#aaa', marginBottom: '2px' }}><span>{filterHeightMin / 100}m</span><span>{filterHeightMax / 100}m</span></div>
                  <input type="range" min={140} max={220} step={1} value={filterHeightMin} onChange={(e) => { const v = Number(e.target.value); if (v <= filterHeightMax) handleHeightRangeChange(v, filterHeightMax); }} style={{ width: '100%', accentColor: '#007bff' }} />
                  <input type="range" min={140} max={220} step={1} value={filterHeightMax} onChange={(e) => { const v = Number(e.target.value); if (v >= filterHeightMin) handleHeightRangeChange(filterHeightMin, v); }} style={{ width: '100%', accentColor: '#007bff', marginTop: '-8px' }} />
                </div>)}
              </div>
              {!currentUserIsM2M && (<div data-testid="filter-status" style={{ borderTop: '1px solid #333', paddingTop: '10px' }}>
                <div style={{ fontSize: '13px', color: '#fff', fontWeight: 'bold', marginBottom: '8px' }}>{t('status')}</div>
                <button type="button" onClick={() => handleToggleFilterValue('status')} style={{ width: '100%', padding: '8px 4px', backgroundColor: filterStatusVal ? '#0e7490' : '#2a2a2a', color: '#fff', border: filterStatusVal ? '1px solid #0e7490' : '1px solid #444', borderRadius: '6px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'center', opacity: filterStatusVal ? 1 : 0.45, filter: filterStatusVal ? 'none' : 'grayscale(100%)' }} data-testid="button-filter-status">{filterStatusVal ? t(profileStatusLabelKey(filterStatusVal) || 'justBrowsing') : t('DoesntMatter')}</button>
              </div>)}
              {currentUserIsM2M && (<div data-testid="filter-m2m-preference-matcher" style={{ borderTop: '1px solid #333', paddingTop: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onClick={() => handleToggleFilterItem('prefMatcher')}>
                  <input type="checkbox" checked={filterPrefMatcherOn} onChange={() => {}} style={{ width: '16px', height: '16px', accentColor: '#007bff', cursor: 'pointer' }} />
                  <span style={{ fontSize: '13px', color: '#fff', fontWeight: 'bold' }}>{t('preferenceMatcher')}</span>
                </div>
                <div style={{ fontSize: '11px', color: '#888', marginTop: '2px', paddingLeft: '24px' }}>{t('m2m')}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px', paddingLeft: '24px' }}>
                  <button type="button" onClick={() => handleToggleFilterValue('role')} style={{ flex: '1 1 40%', minWidth: '90px', padding: '8px 4px', backgroundColor: roleFilterActive ? '#e11d48' : '#2a2a2a', color: '#fff', border: roleFilterActive ? '1px solid #e11d48' : '1px solid #444', borderRadius: '6px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'center', opacity: roleFilterActive ? 1 : 0.45, filter: roleFilterActive ? 'none' : 'grayscale(100%)' }} data-testid="button-filter-role">{roleFilterLabel}</button>
                  <button type="button" onClick={() => handleToggleFilterValue('safety')} style={{ flex: '1 1 40%', minWidth: '90px', padding: '8px 4px', backgroundColor: filterSafetyVal && filterSafetyVal !== 'Off' ? '#2563eb' : '#2a2a2a', color: '#fff', border: filterSafetyVal && filterSafetyVal !== 'Off' ? '1px solid #2563eb' : '1px solid #444', borderRadius: '6px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'center', opacity: filterSafetyVal && filterSafetyVal !== 'Off' ? 1 : 0.45, filter: filterSafetyVal && filterSafetyVal !== 'Off' ? 'none' : 'grayscale(100%)' }}>{filterSafetyVal && filterSafetyVal !== 'Off' ? formatTagText(t(filterSafetyVal)) : FILTER_CYCLE_COPY[lang].depends}</button>
                  <button type="button" onClick={() => handleToggleFilterValue('playstyle')} style={{ flex: '1 1 40%', minWidth: '90px', padding: '8px 4px', backgroundColor: filterPlaystyleVal && filterPlaystyleVal !== 'Off' ? '#16a34a' : '#2a2a2a', color: '#fff', border: filterPlaystyleVal && filterPlaystyleVal !== 'Off' ? '1px solid #16a34a' : '1px solid #444', borderRadius: '6px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'center', opacity: filterPlaystyleVal && filterPlaystyleVal !== 'Off' ? 1 : 0.45, filter: filterPlaystyleVal && filterPlaystyleVal !== 'Off' ? 'none' : 'grayscale(100%)' }}>{filterPlaystyleVal === 'Party✓' ? FILTER_CYCLE_COPY[lang].partyWithStuff : filterPlaystyleVal && filterPlaystyleVal !== 'Off' ? formatTagText(t(filterPlaystyleVal)) : FILTER_CYCLE_COPY[lang].depends}</button>
                  <button
                    type="button"
                    title={t('How Many')}
                    aria-label={`${t('How Many')}: ${
                      filterHowManyVal === '1on1'
                        ? t('1on1')
                        : filterHowManyVal === 'group'
                          ? (HOW_MANY_GROUP_LABELS[lang] ?? 'Groups Only')
                          : t('DoesntMatter')
                    }`}
                    aria-pressed={filterHowManyVal !== DEFAULT_HOW_MANY_FILTER}
                    onClick={() => handleToggleFilterValue('howMany')}
                    style={{
                      flex: '1 1 40%',
                      minWidth: '90px',
                      padding: '8px 4px',
                      backgroundColor: filterHowManyVal === DEFAULT_HOW_MANY_FILTER ? '#2a2a2a' : '#9333ea',
                      color: '#fff',
                      border: filterHowManyVal === DEFAULT_HOW_MANY_FILTER ? '1px solid #444' : '1px solid #9333ea',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      textAlign: 'center',
                      opacity: filterHowManyVal === DEFAULT_HOW_MANY_FILTER ? 0.75 : 1,
                      cursor: 'pointer',
                    }}
                  >
                    {filterHowManyVal === '1on1'
                      ? formatTagText(t('1on1'))
                      : filterHowManyVal === 'group'
                        ? (HOW_MANY_GROUP_LABELS[lang] ?? 'Groups Only')
                        : t('DoesntMatter')}
                  </button>
                  <button type="button" onClick={() => handleToggleFilterValue('where')} style={{ flex: '1 1 40%', minWidth: '90px', padding: '8px 4px', backgroundColor: filterWhereVal && filterWhereVal !== 'Off' ? '#d97706' : '#2a2a2a', color: '#fff', border: filterWhereVal && filterWhereVal !== 'Off' ? '1px solid #d97706' : '1px solid #444', borderRadius: '6px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'center', opacity: filterWhereVal && filterWhereVal !== 'Off' ? 1 : 0.45, filter: filterWhereVal && filterWhereVal !== 'Off' ? 'none' : 'grayscale(100%)' }}>{filterWhereVal && filterWhereVal !== 'Off' ? formatTagText(t(filterWhereVal)) : t('Anywhere')}</button>
                </div>
              </div>)}
              {filterSubscriptionActive && (
                <div style={{ borderTop: '1px solid #333', paddingTop: '10px' }}>
                  <div style={{ fontSize: '11px', color: '#aaa', marginBottom: '8px' }}>
                    {FILTER_UI_COPY[lang].filterSubscriptionExpires} {new Date(filterSubUntil).toLocaleDateString()}
                  </div>
                  <button
                    type="button"
                    disabled={isFilterAccessRenewing || paymentCheckPending}
                    aria-busy={isFilterAccessRenewing || paymentCheckPending}
                    onClick={() => { void handleRenewFilterAccess('active_filter_subscription', true); }}
                    style={{
                      width: '100%',
                      padding: '9px 10px',
                      border: '1px solid #2563eb',
                      borderRadius: '6px',
                      background: '#1d4ed8',
                      color: '#fff',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      cursor: isFilterAccessRenewing || paymentCheckPending ? 'wait' : 'pointer',
                      opacity: isFilterAccessRenewing || paymentCheckPending ? 0.7 : 1,
                    }}
                  >
                    {isFilterAccessRenewing
                      ? FILTER_UI_COPY[lang].renewingAccess
                      : paymentCheckPending
                        ? FILTER_UI_COPY[lang].renewalPending
                        : FILTER_UI_COPY[lang].renewEarly}
                  </button>
                </div>
              )}
                </>
              ) : (
                <div style={{ borderTop: '1px solid #333', paddingTop: '10px' }}>
                  <div style={{ color: '#bbb', fontSize: '12px', lineHeight: '1.45', marginBottom: '10px' }}>{FILTER_UI_COPY[lang].accessRequired}</div>
                  <button type="button" onClick={() => { void handleRenewFilterAccess('filter_access_prompt'); }} style={{ width: '100%', padding: '9px 10px', border: '1px solid #2563eb', borderRadius: '6px', background: '#1d4ed8', color: '#fff', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>{FILTER_UI_COPY[lang].renewAccess}</button>
                </div>
              )}
            </div>
            </GridFilterModule>
          )}
          {hasDiscoveryModule && (
            <button onClick={handleRefresh} style={{ width: '36px', height: '36px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }} title={t('refresh')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path></svg>
            </button>
          )}
        </div>
      </header>

      <StatusBarModule
        tickets={spinState?.chances ?? 0}
        onlineUsers={onlineUserCount}
        gramBalance={walletGramBalance}
        tier={statusTier}
        copy={STATUS_BAR_COPY[lang]}
      />

      {showScreenHelp && (
        <ScreenHelpOverlay
          lang={lang}
          view={view}
          viewLabel={t(view)}
          filterEnabled={gridFilterEnabled}
          discoveryEnabled={hasDiscoveryModule}
          starWheelEnabled={starWheelEnabled}
          flyingMessageEnabled={flyingMessageEnabled}
          onClose={() => setShowScreenHelp(false)}
        />
      )}

      <main style={{ flex: 1, position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {gridFilterEnabled && (
          <div style={{ display: view === 'grid' ? 'block' : 'none', height: '100%', flex: 1 }}>
            <NearbyGridModule
              users={gridFilteredUsers}
              currentUserId={currentUser?.id || null}
              isOnline={isOnlineWithin15Min}
              passesFilter={checkFilterPass}
              formatDistance={formatDistanceBigUnit}
              onSelectProfile={handleCardClick}
              t={t}
              interestLabel={profileInterestCopy.received}
            />
          </div>
        )}

        {view === 'swipe' && gridFilterEnabled && (
          <Suspense fallback={<div role="status" style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center', color: '#aaa' }}>{t('swipe')}</div>}>
            <DailySwipeModule
              key={currentUser?.id || 'no-account'}
              users={dailySwipeUsers}
              accountId={currentUser?.id || null}
              onRightSwipe={handleSendInterest}
              onKnown={handleStartKnownReview}
              onSwipeDecision={(user, direction) =>
                appendSwipeDirectionToPrivateNote(user.id, direction)}
              onRefresh={() => { void handleRefresh(); }}
              formatDistance={formatDistanceBigUnit}
              formatLastSeen={(lastSeen) =>
                renderLastSeenBigUnit(formatLastSeenBigUnit(lastSeen), t)}
              formatHowMany={howManyLabel}
              showPreferenceTags={currentUserIsM2M}
              t={t}
            />
          </Suspense>
        )}

        {mapModuleEnabled && (
          <div style={{ display: view === 'map' ? 'block' : 'none', height: '100%', width: '100%', position: 'relative', flex: 1, zIndex: 1 }}>
            {(hasOpenedMap || !gridFilterEnabled) && (
            <Suspense fallback={<div role="status" style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', color: '#aaa' }}>{t('map')}</div>}>
              <MapView
                location={location}
                isVisible={view === 'map'}
                currentUser={currentUser}
                users={mapFilteredUsers}
                gridVisible={gridVisible}
                isOnline={isOnlineWithin15Min}
                profileImageLabel={t('profileImage')}
                onSelectProfile={handleCardClick}
                lang={lang}
                apiPost={(path, body) => workerPostRef.current(path, body)}
                startInvoice={startInvoice}
                onPartyPriceChanged={setMapPartyPostPrice}
                isAdmin={isAdmin}
              />
            </Suspense>
          )}
          </div>
        )}

        {!hasDiscoveryModule && (
          <div role="status" style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center', padding: '24px', color: '#aaa', textAlign: 'center', lineHeight: 1.5 }}>
            {NO_DISCOVERY_MODULES_COPY[lang]}
          </div>
        )}
      </main>

      {activeProfile && (
        <div
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.7)', zIndex: 9999, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedProfile(null);
          }}
        >
          <div style={{ position: 'relative', backgroundColor: '#1e1e1e', borderTopLeftRadius: '20px', borderTopRightRadius: '20px', padding: '24px 20px 40px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', boxSizing: 'border-box', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            {!isViewingSelf && (
              <div style={{ position: 'absolute', top: '14px', right: '14px', zIndex: 5, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button type="button" onClick={(e) => { e.stopPropagation(); setShowNoteBox((v) => !v); }} data-testid="button-private-note" style={{ minWidth: '44px', minHeight: '44px', padding: '6px', backgroundColor: noteDraft ? '#b45309' : '#2a2a2a', border: '1px solid #444', borderRadius: '8px', fontSize: '16px', cursor: 'pointer' }} title={t('privateNote')} aria-label={t('privateNote')}><span style={{ fontSize: '8px', lineHeight: 1 }}>📝</span></button>
              </div>
            )}
            {!isViewingSelf && isAdmin && (
              <div
                data-testid="admin-profile-actions"
                style={{ position: 'absolute', top: '14px', left: '14px', zIndex: 5, display: 'flex', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: '6px', maxWidth: 'calc(100% - 64px)' }}
              >
                <button type="button" onClick={(e) => { e.stopPropagation(); void handleOpenAdminEdit(); }} data-testid="admin-edit-profile" style={{ minWidth: '44px', minHeight: '44px', padding: '6px', backgroundColor: '#1d4ed8', border: '1px solid #444', borderRadius: '8px', fontSize: '18px', cursor: 'pointer' }} title={adminProfileActionCopy[lang].adminEditButton} aria-label={adminProfileActionCopy[lang].adminEditButton}><span aria-hidden="true">✎</span></button>
              </div>
            )}
            {isViewingSelf && (
              <div style={{ position: 'absolute', top: '14px', right: '14px', zIndex: 5, display: 'flex', gap: '6px' }}>
                <button type="button" onClick={(e) => { e.stopPropagation(); handleResetProfile(); }} style={{ padding: '2px 8px', backgroundColor: '#1d4ed8', border: '1px solid #444', borderRadius: '6px', fontSize: '12px', color: '#fff', cursor: 'pointer' }} title={t('resetProfile')}>{t('resetProfile')}</button>
              </div>
            )}
            {isViewingSelf && isAdmin && (
              <div style={{ position: 'absolute', top: '14px', left: '14px', zIndex: 6 }}>
                <button type="button" onClick={(e) => { e.stopPropagation(); setSelectedProfile(null); setShowAdminMenu(true); }} style={{ width: '30px', height: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#4b5563', border: '1px solid #6b7280', borderRadius: '6px', fontSize: '16px', color: '#fff', cursor: 'pointer', lineHeight: 1 }} title={t('adminMenu')} aria-label={t('adminMenu')}><span style={{ fontSize: '8px', lineHeight: 1 }}>⚙</span></button>
              </div>
            )}
            <div style={{ width: '40px', height: '4px', backgroundColor: '#444', borderRadius: '2px', marginBottom: '16px' }} />
            <div style={{ width: '100%', maxWidth: '420px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{ width: '90px', height: '90px', borderRadius: '50%', overflow: 'hidden', backgroundColor: '#222', border: '3px solid #007bff', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '12px', filter: passesFilterForActive ? 'none' : 'grayscale(100%)' }}>
                {activeProfile.avatar ? (<img src={activeProfile.avatar} alt={activeProfile.name || t('profileImage')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />) : (<span style={{ fontSize: '32px', fontWeight: 'bold', color: '#fff' }}>{activeProfile.name ? activeProfile.name.charAt(0).toUpperCase() : 'U'}</span>)}
              </div>
              <h2 style={{ fontSize: '20px', marginBottom: '6px', color: '#ffffff', fontWeight: 'bold' }}>{activeProfile.name}</h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', fontSize: '13px', color: '#ccc', marginBottom: '16px', alignItems: 'center' }}>
                {!activeProfile.hide_age && (typeof activeProfile.age === 'number' ? activeProfile.age : calculateAge(activeProfile.dob)) && <span>{typeof activeProfile.age === 'number' ? activeProfile.age : calculateAge(activeProfile.dob)}</span>}
                <span style={{ fontSize: '6.5px', lineHeight: 1 }}>{activeProfile.zodiac || getZodiacSignEmoji(activeProfile.dob)}</span><span>&bull;</span><span>{activeProfile.height}</span><span>&bull;</span><span>{activeProfile.weight}</span>
                {typeof activeProfile.karma === 'number' && <span data-testid={`profile-karma-${activeProfile.id}`}>{t('karma')}: {activeProfile.karma}</span>}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', fontSize: '13px', color: '#ccc', marginBottom: '16px', alignItems: 'center' }}>
                {isViewingSelf ? <span>&nbsp;</span> : <><span>{formatDistanceBigUnit(activeProfile.distance)} {t('away')}</span><span>&bull;</span></>}<span style={{ color: '#4ade80' }} data-testid="profile-status-or-last-seen">{(() => { const token = formatLastSeenBigUnit(activeProfile.last_seen); const statusKey = !(activeProfile.gender === 'man' && activeProfile.seeking === 'men') ? profileStatusLabelKey(activeProfile.non_man_mode) : null; return token === 'online' && statusKey ? t(statusKey) : renderLastSeenBigUnit(token, t); })()}</span>
              </div>
              {isViewingSelf && (<div style={{ display: 'flex', width: '100%', justifyContent: 'center', marginBottom: '14px', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                <button type="button" onClick={handleHideAgeToggle} style={{ padding: '8px 16px', backgroundColor: hideAge ? '#e11d48' : '#16a34a', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' }}>{hideAge ? t('ageHidden') : t('ageShown')}</button>
                {hideAgeExpiry && <span style={{ fontSize: '10px', color: '#888' }}>{t('expires')} {new Date(hideAgeExpiry).toLocaleDateString()}</span>}
                {!paidUnlocked && isPaidEntitlementActive({ hide_age: hideAge, hide_age_expiry: hideAgeExpiry }, 'hideAge', uiClock) && (
                  <button
                    type="button"
                    onClick={() => { void handleRenewHideAge(true); }}
                    disabled={isHideAgeRenewing || paymentCheckPending}
                    aria-busy={isHideAgeRenewing || paymentCheckPending}
                    style={{ width: '100%', maxWidth: '260px', padding: '7px 10px', border: '1px solid #60a5fa', borderRadius: '6px', backgroundColor: isHideAgeRenewing || paymentCheckPending ? '#374151' : '#2563eb', color: '#fff', fontSize: '12px', fontWeight: 700, cursor: isHideAgeRenewing || paymentCheckPending ? 'wait' : 'pointer', opacity: isHideAgeRenewing || paymentCheckPending ? 0.75 : 1 }}
                  >
                    {isHideAgeRenewing ? paidFeatureNoticeCopy.renewing : paidFeatureNoticeCopy.renewHideAge}
                  </button>
                )}
                {isPaidEntitlementActive({ grid_visible: gridVisible, invisible_expiry: invisibleExpiry }, 'invisible', uiClock) && (
                  <div style={{ width: '100%', maxWidth: '260px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                    {invisibleExpiry && <span style={{ fontSize: '10px', color: '#888' }}>{t('expires')} {new Date(invisibleExpiry).toLocaleDateString()}</span>}
                    <button
                      type="button"
                      onClick={() => { void handleRenewInvisibility(true); }}
                      disabled={isInvisibleRenewing || paymentCheckPending}
                      aria-busy={isInvisibleRenewing || paymentCheckPending}
                      style={{ width: '100%', padding: '7px 10px', border: '1px solid #60a5fa', borderRadius: '6px', backgroundColor: isInvisibleRenewing || paymentCheckPending ? '#374151' : '#2563eb', color: '#fff', fontSize: '12px', fontWeight: 700, cursor: isInvisibleRenewing || paymentCheckPending ? 'wait' : 'pointer', opacity: isInvisibleRenewing || paymentCheckPending ? 0.75 : 1 }}
                    >
                      {isInvisibleRenewing ? paidFeatureNoticeCopy.renewing : paidFeatureNoticeCopy.renewInvisible}
                    </button>
                  </div>
                )}
              </div>)}
              {!isViewingSelf && (
                <div style={{ width: '100%', marginTop: '16px', marginBottom: '8px', minHeight: '0' }}>
                  {showNoteBox && (<>
                    <textarea value={noteDraft} maxLength={100} onChange={(e) => savePrivateNote(activeProfile?.id, e.target.value)} placeholder={t('notePlaceholder')} rows={2} style={{ width: '100%', boxSizing: 'border-box', fontSize: '12px', padding: '6px 8px', backgroundColor: '#121212', color: '#eee', border: '1px solid #333', borderRadius: '6px', resize: 'none' }} />
                    <div style={{ fontSize: '10px', color: '#666', textAlign: 'right' }}>{noteDraft.length}/100</div>
                  </>)}
                </div>
              )}
              <div style={{ width: '100%', borderTop: '1px solid #333', margin: '4px 0 16px 0' }} />
              {targetIsManSeekingMan && (
                <div style={{ display: 'flex', gap: '6px', width: '100%', justifyContent: 'center', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, padding: '10px 4px', backgroundColor: '#e11d48', color: '#fff', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', textAlign: 'center', opacity: (isViewingSelf ? false : tagMatchesRole(filterRoleVal, activeProfile.role_pref || 'Versatile')) ? 1 : 0.3, filter: (isViewingSelf ? false : tagMatchesRole(filterRoleVal, activeProfile.role_pref || 'Versatile')) ? 'none' : 'grayscale(100%)' }}>{formatTagText(t(activeProfile.role_pref || 'Versatile'))}</div>
                  <div style={{ flex: 1, padding: '10px 4px', backgroundColor: '#2563eb', color: '#fff', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', textAlign: 'center', opacity: (isViewingSelf ? false : tagMatchesSafety(filterSafetyVal, activeProfile.safety_pref || 'Safe')) ? 1 : 0.3, filter: (isViewingSelf ? false : tagMatchesSafety(filterSafetyVal, activeProfile.safety_pref || 'Safe')) ? 'none' : 'grayscale(100%)' }}>{formatTagText(t(activeProfile.safety_pref || 'Safe'))}</div>
                  {isViewingSelf ? (<div style={{ flex: 1, position: 'relative', display: 'flex' }}>
                    <button type="button" onClick={async () => { if (currentUser?.playstyle_pref !== 'Party' && currentUser?.playstyle_pref !== 'Party✓') return; const nextPlaystyle = playstylePref === 'Party✓' ? 'Party' : 'Party✓'; setPlaystylePref(nextPlaystyle); setFilterPlaystyleVal(nextPlaystyle); const updated = { ...activeProfile, playstyle_pref: nextPlaystyle }; setSelectedProfile(updated); await handleUpdateSelfField({ playstyle_pref: nextPlaystyle }); if (nextPlaystyle === 'Party✓') { setShowStuffBubble(true); setTimeout(() => setShowStuffBubble(false), 3000); } }} style={{ width: '100%', padding: '10px 4px', backgroundColor: '#16a34a', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', cursor: (currentUser?.playstyle_pref === 'Party' || currentUser?.playstyle_pref === 'Party✓') ? 'pointer' : 'not-allowed', textAlign: 'center', opacity: (currentUser?.playstyle_pref === 'Party' || currentUser?.playstyle_pref === 'Party✓') ? 1 : 0.4 }}>{formatTagText(t(playstylePref))}</button>
                    {showStuffBubble && (<div style={{ position: 'absolute', bottom: '115%', left: '50%', transform: 'translateX(-50%)', backgroundColor: '#ffffff', color: '#000000', padding: '4px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', whiteSpace: 'nowrap', boxShadow: '0 2px 6px rgba(0,0,0,0.4)', zIndex: 20 }}>{t('iGotStuff')}<div style={{ position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)', borderWidth: '4px', borderStyle: 'solid', borderColor: '#ffffff transparent transparent transparent' }} /></div>)}
                  </div>) : (<div style={{ flex: 1, padding: '10px 4px', backgroundColor: '#16a34a', color: '#fff', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', textAlign: 'center', opacity: tagMatchesPlaystyle(currentUser?.playstyle_pref ?? playstylePref, activeProfile.playstyle_pref || 'Clean') ? 1 : 0.3, filter: tagMatchesPlaystyle(currentUser?.playstyle_pref ?? playstylePref, activeProfile.playstyle_pref || 'Clean') ? 'none' : 'grayscale(100%)' }}>{formatTagText(t(activeProfile.playstyle_pref || 'Clean'))}</div>)}
                  <div style={{ flex: 1, padding: '10px 4px', backgroundColor: '#9333ea', color: '#fff', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', textAlign: 'center', opacity: (isViewingSelf ? false : tagMatchesHowMany(filterHowManyVal, activeProfile.how_many_pref || 'DoesntMatter')) ? 1 : 0.3, filter: (isViewingSelf ? false : tagMatchesHowMany(filterHowManyVal, activeProfile.how_many_pref || 'DoesntMatter')) ? 'none' : 'grayscale(100%)' }}>{formatTagText(howManyLabel(activeProfile.how_many_pref))}</div>
                  {isViewingSelf ? (<button type="button" onClick={async () => { const nextWhere = wherePref === 'Host' ? 'Travel' : (wherePref === 'Travel' ? null : 'Host'); setWherePref(nextWhere); const updated = { ...activeProfile, where_pref: nextWhere }; setSelectedProfile(updated); await handleUpdateSelfField({ where_pref: nextWhere }); }} style={{ flex: 1, padding: '10px 4px', backgroundColor: '#d97706', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'center', opacity: 1 }}>{formatTagText(wherePref === null ? t('Anywhere') : t(wherePref))}</button>) : (<div style={{ flex: 1, padding: '10px 4px', backgroundColor: '#d97706', color: '#fff', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', textAlign: 'center', opacity: tagMatchesWhere(filterWhereVal, activeProfile.where_pref || null) ? 1 : 0.3, filter: tagMatchesWhere(filterWhereVal, activeProfile.where_pref || null) ? 'none' : 'grayscale(100%)' }}>{formatTagText(activeProfile.where_pref ? t(activeProfile.where_pref) : t('Anywhere'))}</div>)}
                </div>
              )}
              {!isViewingSelf && passesFilterForActive && (
                <div
                  data-testid={`profile-actions-${activeProfile.id}`}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', width: '100%', marginTop: '20px' }}
                >
                  <button
                    type="button"
                    onClick={(event) => { event.stopPropagation(); void handleSendInterest(activeProfile); }}
                    disabled={
                      interestSendingTo === activeProfile.id ||
                      interestSendingTo !== null ||
                      activeInterestCoolingDown ||
                      activeProfile.interest_state_known !== true
                    }
                    aria-busy={interestSendingTo === activeProfile.id}
                    aria-label={activeInterestAccessibleLabel}
                    title={activeInterestAccessibleLabel}
                    data-testid={`button-send-interest-${activeProfile.id}`}
                    style={{
                      flex: '1 1 0',
                      minWidth: 0,
                      minHeight: '48px',
                      padding: '10px 8px',
                      backgroundColor: activeInterestCoolingDown || activeProfile.interest_state_known !== true
                        ? '#374151'
                        : '#be123c',
                      color: activeInterestCoolingDown || activeProfile.interest_state_known !== true
                        ? '#9ca3af'
                        : '#fff',
                      border: 'none',
                      borderRadius: '6px',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: interestSendingTo || activeInterestCoolingDown || activeProfile.interest_state_known !== true
                        ? 'not-allowed'
                        : 'pointer',
                      opacity: interestSendingTo || activeInterestCoolingDown || activeProfile.interest_state_known !== true
                        ? 0.65
                        : 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                    }}
                  >
                    <span aria-hidden="true" style={{ flexShrink: 0, fontSize: '6.5px', lineHeight: 1 }}>❤️</span>
                    <span style={{ minWidth: 0, textAlign: 'center', lineHeight: 1.15 }}>
                      {activeInterestButtonText}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartChat(activeProfile)}
                    data-testid={`button-message-profile-${activeProfile.id}`}
                    style={{
                      flex: '1 1 0',
                      minWidth: 0,
                      minHeight: '48px',
                      padding: '10px 8px',
                      backgroundColor: '#0088cc',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '6px',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      lineHeight: 1.15,
                      textAlign: 'center',
                    }}
                  >
                    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                      <rect x="3" y="5" width="18" height="14" rx="2" />
                      <path d="m3 7 9 6 9-6" />
                    </svg>
                    <span>{t('sendMessage')}</span>
                  </button>
                  {activeInterestStatusMessage && (
                    <div
                      role="status"
                      data-testid={`status-interest-${activeProfile.id}`}
                      style={{ flexBasis: '100%', marginTop: '0', color: '#d1d5db', fontSize: '12px', textAlign: 'center' }}
                    >
                      {activeInterestStatusMessage}
                    </div>
                  )}
                </div>
              )}
              {!isViewingSelf && (
                <div
                  data-testid={`known-profile-actions-${activeProfile.id}`}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', width: '100%', marginTop: '12px' }}
                >
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleStartKnownReview(activeProfile);
                    }}
                    disabled={
                      knownSendingTo !== null ||
                      activeProfile.known_review_state_known !== true ||
                      activeProfile.known_reviewed === true
                    }
                    aria-busy={knownSendingTo === activeProfile.id}
                    aria-label={
                      activeProfile.known_reviewed === true
                        ? knownCopy.knownAlreadyAsked
                        : knownCopy.knownProfileAction
                    }
                    data-testid={`button-known-profile-${activeProfile.id}`}
                    style={{
                      flex: '1 0 100%',
                      minWidth: 0,
                      minHeight: '48px',
                      padding: '10px 12px',
                      backgroundColor:
                        activeProfile.known_review_state_known !== true ||
                        activeProfile.known_reviewed === true ||
                        knownSendingTo !== null
                          ? '#374151'
                          : '#7c3aed',
                      color:
                        activeProfile.known_review_state_known !== true ||
                        activeProfile.known_reviewed === true ||
                        knownSendingTo !== null
                          ? '#9ca3af'
                          : '#fff',
                      border: 'none',
                      borderRadius: '6px',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor:
                        activeProfile.known_review_state_known !== true ||
                        activeProfile.known_reviewed === true ||
                        knownSendingTo !== null
                          ? 'not-allowed'
                          : 'pointer',
                      opacity:
                        activeProfile.known_review_state_known !== true ||
                        activeProfile.known_reviewed === true ||
                        knownSendingTo !== null
                          ? 0.7
                          : 1,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {knownSendingTo === activeProfile.id
                      ? knownCopy.knownSubmitting
                      : activeProfile.known_reviewed === true
                        ? knownCopy.knownAlreadyAsked
                        : knownCopy.knownProfileAction}
                  </button>
                  {knownRequestFeedback?.profileId === activeProfile.id && (
                    <div
                      role={knownRequestFeedback.status === 'failed' ? 'alert' : 'status'}
                      data-testid={`status-known-${activeProfile.id}`}
                      style={{
                        flexBasis: '100%',
                        color: knownRequestFeedback.status === 'failed' ? '#fca5a5' : '#86efac',
                        fontSize: '12px',
                        textAlign: 'center',
                      }}
                    >
                      {knownRequestFeedback.status === 'failed'
                        ? knownCopy.knownProfileFailed
                        : knownCopy.knownProfileSent}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {starWheelEnabled && (
        <StarMenuWheelModule
          open={isGamesMenuOpen}
          spinBusy={!currentUser || spinBusy}
          chances={spinState?.chances ?? 0}
          chancesExpireAt={spinState?.chancesExpireAt ?? null}
          odds={spinOdds}
          lastResult={spinResult}
          notice={spinNotice}
          items={entry.starMenuItems}
          copy={{ ...spinWheelCopy[lang], menu: t('gamesApps') }}
          onToggle={() => setIsGamesMenuOpen((value) => !value)}
          onSpin={() => void handleSpin()}
          onBuyStars={() => void handleBuySpin('stars')}
          onBuyTon={() => void handleBuySpin('gram')}
          onOpenExternal={handleOpenExternalApp}
        />
      )}
      {filterAccessNotice && (
        <div role="status" aria-live="polite" style={{ position: 'fixed', right: '12px', bottom: '112px', zIndex: 6000, maxWidth: 'min(280px, calc(100vw - 24px))', padding: '9px 11px', borderRadius: '8px', border: '1px solid #4b5563', backgroundColor: '#1f2937', color: '#f3f4f6', fontSize: '12px', lineHeight: 1.4, textAlign: 'center', overflowWrap: 'anywhere', boxShadow: '0 4px 14px rgba(0,0,0,0.45)' }}>
          {filterAccessNotice === 'ended'
            ? FILTER_UI_COPY[lang].accessEnded
            : FILTER_UI_COPY[lang].accessRestored}
          {filterAccessNotice === 'ended' && (
            <button
              type="button"
              onClick={() => { void handleRenewFilterAccess('filter_expiry_notice'); }}
              disabled={isFilterAccessRenewing}
              aria-busy={isFilterAccessRenewing}
              style={{ width: '100%', marginTop: '9px', padding: '7px 10px', border: '1px solid #60a5fa', borderRadius: '6px', backgroundColor: isFilterAccessRenewing ? '#374151' : '#2563eb', color: '#fff', fontSize: '12px', fontWeight: 700, cursor: isFilterAccessRenewing ? 'wait' : 'pointer', opacity: isFilterAccessRenewing ? 0.75 : 1 }}
            >
              {isFilterAccessRenewing ? FILTER_UI_COPY[lang].renewingAccess : FILTER_UI_COPY[lang].renewFromNotice}
            </button>
          )}
        </div>
      )}
      {hideAgeNotice && (
        <div role="status" aria-live="polite" style={{ position: 'fixed', right: '12px', bottom: `${112 + (filterAccessNotice ? 104 : 0)}px`, zIndex: 6000, maxWidth: 'min(280px, calc(100vw - 24px))', padding: '9px 11px', borderRadius: '8px', border: `1px solid ${hideAgeNotice === 'ended' ? '#665500' : '#166534'}`, backgroundColor: hideAgeNotice === 'ended' ? '#211b05' : '#052e16', color: hideAgeNotice === 'ended' ? '#ffe082' : '#dcfce7', fontSize: '12px', lineHeight: 1.4, textAlign: 'center', overflowWrap: 'anywhere', boxShadow: '0 4px 14px rgba(0,0,0,0.45)' }}>
          {hideAgeNoticeMessage}
          {hideAgeNotice === 'ended' && (
            <button
              type="button"
              onClick={() => void handleRenewHideAge()}
              disabled={isHideAgeRenewing}
              aria-busy={isHideAgeRenewing}
              style={{ width: '100%', marginTop: '9px', padding: '7px 10px', border: '1px solid #60a5fa', borderRadius: '6px', backgroundColor: isHideAgeRenewing ? '#374151' : '#2563eb', color: '#fff', fontSize: '12px', fontWeight: 700, cursor: isHideAgeRenewing ? 'wait' : 'pointer', opacity: isHideAgeRenewing ? 0.75 : 1 }}
            >
              {isHideAgeRenewing ? paidFeatureNoticeCopy.renewing : paidFeatureNoticeCopy.renewHideAge}
            </button>
          )}
        </div>
      )}
      {invisibleNotice && (
        <div role="status" aria-live="polite" style={{ position: 'fixed', right: '12px', bottom: `${112 + (filterAccessNotice ? 104 : 0) + (hideAgeNotice ? 104 : 0)}px`, zIndex: 6000, maxWidth: 'min(280px, calc(100vw - 24px))', padding: '9px 11px', borderRadius: '8px', border: `1px solid ${invisibleNotice === 'ended' ? '#665500' : '#166534'}`, backgroundColor: invisibleNotice === 'ended' ? '#211b05' : '#052e16', color: invisibleNotice === 'ended' ? '#ffe082' : '#dcfce7', fontSize: '12px', lineHeight: 1.4, textAlign: 'center', overflowWrap: 'anywhere', boxShadow: '0 4px 14px rgba(0,0,0,0.45)' }}>
          {invisibleNoticeMessage}
          {invisibleNotice === 'ended' && (
            <button
              type="button"
              onClick={() => void handleRenewInvisibility()}
              disabled={isInvisibleRenewing}
              aria-busy={isInvisibleRenewing}
              style={{ width: '100%', marginTop: '9px', padding: '7px 10px', border: '1px solid #60a5fa', borderRadius: '6px', backgroundColor: isInvisibleRenewing ? '#374151' : '#2563eb', color: '#fff', fontSize: '12px', fontWeight: 700, cursor: isInvisibleRenewing ? 'wait' : 'pointer', opacity: isInvisibleRenewing ? 0.75 : 1 }}
            >
              {isInvisibleRenewing ? paidFeatureNoticeCopy.renewing : paidFeatureNoticeCopy.renewInvisible}
            </button>
          )}
        </div>
      )}
      {activePaymentMarker && paymentRecheckPhase && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            right: '12px',
            bottom: `${112 + (filterAccessNotice ? 104 : 0) + (hideAgeNotice ? 104 : 0) + (invisibleNotice ? 104 : 0)}px`,
            zIndex: 6001,
            maxWidth: 'min(280px, calc(100vw - 24px))',
            padding: '9px 11px',
            borderRadius: '8px',
            border: '1px solid #4b5563',
            backgroundColor: '#1f2937',
            color: '#f3f4f6',
            fontSize: '12px',
            lineHeight: 1.4,
            textAlign: 'center',
            overflowWrap: 'anywhere',
            boxShadow: '0 4px 14px rgba(0,0,0,0.45)',
          }}
        >
          <div>{paymentRecheckMessage}</div>
          {paymentRetryAvailable && (
            <button
              type="button"
              onClick={() => { void retryPendingPaymentCheck(); }}
              disabled={isPaymentRetryRunning}
              aria-busy={isPaymentRetryRunning}
              style={{
                width: '100%',
                marginTop: '9px',
                padding: '7px 10px',
                border: '1px solid #60a5fa',
                borderRadius: '6px',
                backgroundColor: isPaymentRetryRunning ? '#374151' : '#2563eb',
                color: '#fff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: isPaymentRetryRunning ? 'wait' : 'pointer',
                opacity: isPaymentRetryRunning ? 0.75 : 1,
              }}
            >
              {isPaymentRetryRunning
                ? PAYMENT_RECHECK_COPY[lang].checkingButton
                : PAYMENT_RECHECK_COPY[lang].checkAgain}
            </button>
          )}
        </div>
      )}

      {walletModuleLoaded && (
        <ErrorBoundary
          key={walletModuleFailed ? 'wallet-retry' : 'wallet'}
          onError={() => {
            // The wallet is an optional extra: keep it switched off rather
            // than letting its failure unmount the grid. Tapping Wallet
            // retries it.
            setWalletModuleFailed(true);
            setWalletModuleLoaded(false);
            setIsWalletConnected(false);
            setGramPayer(null);
          }}
        >
          <Suspense fallback={null}>
            <WalletConnectModule
              manifestUrl={config.tonConnectManifestUrl}
              actionRequest={walletActionRequest}
              receivingWallet={gramReceivingWallet}
              onConnectionChange={setIsWalletConnected}
              onPayerChange={setGramPayer}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      <BottomNavigationModule
        view={view}
        gridEnabled={gridFilterEnabled}
        swipeEnabled={gridFilterEnabled}
        mapEnabled={mapModuleEnabled}
        gridVisible={gridVisible}
        mapVisible={mapVisible}
        walletConnected={isWalletConnected}
        onGrid={handleToggleGrid}
        onSwipe={() => { void handleOpenSwipe(); }}
        onChat={() => handleOpenExternalApp(effectiveDestinations.chatUrl)}
        onWallet={handleWalletClick}
        onMap={handleToggleMap}
        t={t}
      />

      {flyingMessageEnabled && (
        <FlyingMessageModule
          messages={flyingMessages}
          text={flyingMessageText}
          placeholder={flyingCopy.placeholder}
          priceLabel={effectiveFlyingMessagePrice > 0 ? `${effectiveFlyingMessagePrice} ⭐` : flyingCopy.free}
          sendLabel={flyingCopy.send}
          status={flyingComposerStatus}
           statusPersistent={flyingMessageNoticeState.persistent}
           dismissLabel={flyingCopy.dismiss}
           onDismissStatus={dismissFlyingMessageNotice}
          inputDisabled={!currentUser || sendingFlyingMessage || flyingMessageWaitSeconds > 0}
          sendDisabled={!currentUser || !flyingMessageText.trim() || sendingFlyingMessage || flyingMessageWaitSeconds > 0}
          onTextChange={setFlyingMessageText}
          onSubmit={(event) => { event.preventDefault(); void handleSendFlyingMessage(); }}
        />
      )}

      {adminEditTarget && isAdmin && (
        <div
          onClick={closeAdminEdit}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 6000,
            backgroundColor: 'rgba(0,0,0,0.78)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '12px',
            boxSizing: 'border-box',
          }}
        >
          <div
            ref={adminProfileEditDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-profile-edit-title"
            data-testid="dialog-admin-profile-edit"
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '720px',
              maxHeight: 'calc(100dvh - 24px)',
              overflowY: 'auto',
              borderRadius: '16px',
              outline: 'none',
            }}
          >
            {adminEditLoading ? (
              <div
                role="status"
                aria-live="polite"
                style={{
                  padding: '24px',
                  borderRadius: '12px',
                  backgroundColor: '#161616',
                  color: '#ccc',
                  textAlign: 'center',
                }}
              >
                {t('loading')}
              </div>
            ) : adminEditDraft ? (
              <Suspense
                fallback={
                  <div role="status" aria-live="polite" style={{ padding: '24px', borderRadius: '12px', backgroundColor: '#161616', color: '#ccc', textAlign: 'center' }}>
                    {t('loading')}
                  </div>
                }
              >
                <ProfileCompletionModule
                  entry={entry}
                  values={adminEditDraft}
                  isCompletionFlow={false}
                  presentation="embedded"
                  titleOverride={adminProfileActionCopy[lang].adminEditTitle(adminEditTarget.name)}
                  titleId="admin-profile-edit-title"
                  warningOverride={adminProfileActionCopy[lang].adminEditDescription}
                  submitLabel={adminEditSaving
                    ? adminProfileActionCopy[lang].adminEditSaving
                    : adminProfileActionCopy[lang].adminEditSave}
                  submitDisabled={adminEditSaving}
                  lockIdentityFields
                  language={lang}
                  missingFields={{ dob: false, gender: false, height: false, weight: false }}
                  onChange={{
                    dob: (value) => updateAdminEditField('dob', value),
                    gender: (value) => updateAdminEditField('gender', value),
                    seeking: (value) => updateAdminEditField('seeking', value),
                    height: (value) => updateAdminEditField('height', value),
                    weight: (value) => updateAdminEditField('weight', value),
                    rolePref: (value) => updateAdminEditField('rolePref', value),
                    safetyPref: (value) => updateAdminEditField('safetyPref', value),
                    playstylePref: (value) => updateAdminEditField('playstylePref', value),
                    howManyPref: (value) => updateAdminEditField('howManyPref', value),
                    wherePref: (value) => updateAdminEditField('wherePref', value),
                    nonManMode: (value) => updateAdminEditField('nonManMode', value),
                  }}
                  onSubmit={handleSaveAdminEdit}
                  onClose={closeAdminEdit}
                  showCloseButton
                  errorMessage={adminEditError}
                  heightOptions={buildProfileHeightOptions(adminEditDraft.height)}
                  weightOptions={weightOptions}
                  t={t}
                  onCycleRole={() => {
                    const next = cycleNext(adminEditDraft.rolePref, PROFILE_ROLE_CYCLE_OPTIONS)
                      ?? adminEditDraft.rolePref;
                    updateAdminEditField('rolePref', next);
                    return next;
                  }}
                  onCycleSafety={() => {
                    const next = cycleNext(adminEditDraft.safetyPref, PROFILE_SAFETY_CYCLE_OPTIONS)
                      ?? adminEditDraft.safetyPref;
                    updateAdminEditField('safetyPref', next);
                    return next;
                  }}
                  onCyclePlaystyle={() => {
                    const next = cycleNext(adminEditDraft.playstylePref, PROFILE_PLAYSTYLE_CYCLE_OPTIONS)
                      ?? adminEditDraft.playstylePref;
                    updateAdminEditField('playstylePref', next);
                    return next;
                  }}
                  onCycleHowMany={() => {
                    const next = cycleNext(adminEditDraft.howManyPref, PROFILE_HOW_MANY_CYCLE_OPTIONS)
                      ?? adminEditDraft.howManyPref;
                    updateAdminEditField('howManyPref', next);
                    return next;
                  }}
                  onCycleWhere={() => {
                    const next = cycleWhere(adminEditDraft.wherePref, PROFILE_WHERE_CYCLE_OPTIONS)
                      ?? adminEditDraft.wherePref;
                    updateAdminEditField('wherePref', next);
                    return next;
                  }}
                />
              </Suspense>
            ) : (
              <div
                style={{
                  padding: '24px',
                  borderRadius: '12px',
                  backgroundColor: '#161616',
                  color: '#fff',
                  textAlign: 'center',
                }}
              >
                <p role="alert" style={{ color: '#fca5a5', marginTop: 0 }}>
                  {adminEditError || adminProfileActionCopy[lang].adminEditFailed}
                </p>
                <button type="button" onClick={closeAdminEdit} style={{ minHeight: '44px', padding: '8px 14px' }}>
                  {t('close')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {isReady && isAdmin && showAdminMenu && (
        <div
          onClick={() => setShowAdminMenu(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 10000, backgroundColor: 'rgba(0,0,0,0.55)' }}
        >
          <div
            role="menu"
            aria-label={t('adminMenu')}
            onClick={(e) => e.stopPropagation()}
            style={{ position: 'absolute', top: '56px', left: '12px', backgroundColor: '#1e1e1e', border: '1px solid #444', borderRadius: '8px', padding: '6px', minWidth: '210px', maxWidth: 'calc(100vw - 24px)', maxHeight: 'calc(100vh - 72px)', overflowY: 'auto', boxShadow: '0 6px 20px rgba(0,0,0,0.6)', display: 'flex', flexDirection: 'column', gap: '4px' }}
          >
                <button type="button" onClick={() => { setShowAdminMenu(false); setShowRolesModal(true); loadRoles(); }} style={{ padding: '9px 10px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '6px', fontSize: '13px', color: '#fff', cursor: 'pointer', textAlign: 'left' }}>{t('adminVipList')}</button>
                <button type="button" onClick={() => { setShowAdminMenu(false); setShowBlockedModal(true); void loadBlockedAccounts(); }} data-testid="button-open-blocked-accounts" style={{ padding: '9px 10px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '6px', fontSize: '13px', color: '#fff', cursor: 'pointer', textAlign: 'left' }}>Blocked accounts</button>
                <button type="button" onClick={() => { setShowAdminMenu(false); setShowSpinOddsModal(true); void loadSpinOddsEditor(); }} data-testid="button-open-spin-odds" style={{ padding: '9px 10px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '6px', fontSize: '13px', color: '#fff', cursor: 'pointer', textAlign: 'left' }}>Spinwheel prize chances</button>
                <button
                  type="button"
                  onClick={openPaymentReview}
                  data-testid="button-open-payment-review"
                  style={{ padding: '9px 10px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '6px', fontSize: '13px', color: '#fff', cursor: 'pointer', textAlign: 'left' }}
                >
                  {paymentReviewCopy[lang].title}
                </button>
                {flyingMessageEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      setFlyingPriceDraft(String(flyingMessagePrice));
                      setShowFlyingPriceEditor((value) => !value);
                    }}
                    style={{ padding: '9px 10px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '6px', fontSize: '12px', color: '#fff', cursor: 'pointer', textAlign: 'left' }}
                  >
                    {flyingCopy.priceLabel} · {flyingMessagePrice} ⭐
                  </button>
                )}
                {flyingMessageEnabled && showFlyingPriceEditor && (
                  <form
                    onSubmit={(event) => { event.preventDefault(); void handleSaveFlyingPrice(); }}
                    style={{ display: 'flex', gap: '5px', padding: '2px 0 4px' }}
                  >
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      step={1}
                      value={flyingPriceDraft}
                      onChange={(event) => setFlyingPriceDraft(event.target.value)}
                      aria-label={flyingCopy.priceLabel}
                      style={{ flex: 1, minWidth: 0, padding: '7px', backgroundColor: '#121212', color: '#fff', border: '1px solid #555', borderRadius: '5px', fontSize: '12px' }}
                    />
                    <button
                      type="submit"
                      disabled={savingFlyingPrice}
                      style={{ padding: '7px 9px', backgroundColor: '#166534', border: '1px solid #15803d', borderRadius: '5px', color: '#fff', fontSize: '12px', fontWeight: 'bold', cursor: savingFlyingPrice ? 'wait' : 'pointer' }}
                    >
                      {savingFlyingPrice ? flyingCopy.sending : flyingCopy.save}
                    </button>
                  </form>
                )}
                {mapModuleEnabled && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const result = await workerPost('/api/admin/map-party-price');
                        const price = Number(result.starsPrice);
                        if (!Number.isSafeInteger(price) || price < 0 || price > 10_000) {
                          throw new Error('The saved party-post fee is invalid.');
                        }
                        setMapPartyPostPrice(price);
                        setMapPartyPriceDraft(String(price));
                        setShowMapPartyPriceEditor((value) => !value);
                      } catch (error) {
                        window.alert(formatAdminFailure(error, 'Party posting price could not be loaded.'));
                      }
                    }}
                    style={{ padding: '9px 10px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '6px', fontSize: '12px', color: '#fff', cursor: 'pointer', textAlign: 'left' }}
                  >
                    {MAP_ACTIVITY_COPY[lang].adminPartyPrice} · {mapPartyPostPrice} ⭐
                  </button>
                )}
                {mapModuleEnabled && showMapPartyPriceEditor && (
                  <form
                    onSubmit={(event) => { event.preventDefault(); void handleSaveMapPartyPrice(); }}
                    style={{ display: 'flex', gap: '5px', padding: '2px 0 4px' }}
                  >
                    <input
                      type="number"
                      min={0}
                      max={10_000}
                      step={1}
                      value={mapPartyPriceDraft}
                      onChange={(event) => setMapPartyPriceDraft(event.target.value)}
                      aria-label={MAP_ACTIVITY_COPY[lang].adminPartyPrice}
                      style={{ flex: 1, minWidth: 0, padding: '7px', backgroundColor: '#121212', color: '#fff', border: '1px solid #555', borderRadius: '5px', fontSize: '12px' }}
                    />
                    <button
                      type="submit"
                      disabled={savingMapPartyPrice}
                      style={{ padding: '7px 9px', backgroundColor: '#166534', border: '1px solid #15803d', borderRadius: '5px', color: '#fff', fontSize: '12px', fontWeight: 'bold', cursor: savingMapPartyPrice ? 'wait' : 'pointer' }}
                    >
                      {savingMapPartyPrice ? MAP_ACTIVITY_COPY[lang].savingPrice : MAP_ACTIVITY_COPY[lang].savePrice}
                    </button>
                  </form>
                )}
                <button type="button" onClick={() => { setShowAdminMenu(false); setGiftKind('tickets'); setGiftSpinError(''); setShowGiftSpinDialog(true); workerPost('/api/admin/gifts',{action:'list'}).then((g:any)=>setGiftEvents(g.events||[])).catch(()=>{}); }} data-testid="admin-gift-spins-all" style={{ padding: '9px 10px', backgroundColor: '#6b5310', border: '1px solid #f5c518', borderRadius: '6px', fontSize: '13px', color: '#ffe082', cursor: 'pointer', textAlign: 'left' }}>{adminProfileActionCopy[lang].giftSpinsButton}</button>
                <button type="button" onClick={()=>{setShowAdminMenu(false);setGiftKind('edit_profile');setGiftSpinError('');setShowGiftSpinDialog(true);}} data-testid="admin-gift-update-info-all" style={{ padding: '9px 10px', backgroundColor: '#166534', border: '1px solid #15803d', borderRadius: '6px', fontSize: '13px', color: '#fff', cursor: 'pointer', textAlign: 'left' }}>{adminProfileActionCopy[lang].giftUpdateInfoButton}</button>

                {/* Admin Menu → App settings: the three destinations that used
                    to be hardcoded. Each saves one app_settings row. */}
                <div data-testid="admin-app-settings" style={{ borderTop: '1px solid #333', marginTop: '6px', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#93c5fd' }}>{APP_SETTINGS_COPY[lang].heading}</div>
                  {([
                    ['channel_url', 'channelUrl', APP_SETTINGS_COPY[lang].channelUrl, APP_SETTINGS_COPY[lang].channelUrlHint],
                    ['chat_url', 'chatUrl', APP_SETTINGS_COPY[lang].chatUrl, APP_SETTINGS_COPY[lang].chatUrlHint],
                    ['notify_channel', 'notifyChannel', APP_SETTINGS_COPY[lang].notifyChannel, APP_SETTINGS_COPY[lang].notifyChannelHint],
                  ] as const).map(([name, field, label, hint]) => (
                    <form
                      key={name}
                      onSubmit={(event) => {
                        event.preventDefault();
                        const value = (settingsDraft ?? effectiveDestinations)[field];
                        void handleSaveAppSetting(name, value);
                      }}
                      style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}
                    >
                      <label style={{ fontSize: '11px', color: '#bbb' }}>{label}
                        <input
                          type="text"
                          value={(settingsDraft ?? effectiveDestinations)[field]}
                          onChange={(event) => {
                            const base = settingsDraft ?? effectiveDestinations;
                            setSettingsDraft({ ...base, [field]: event.target.value });
                          }}
                          aria-label={label}
                          data-testid={`admin-setting-${name}`}
                          style={{ width: '100%', marginTop: '3px', padding: '7px 8px', backgroundColor: '#121212', color: '#fff', border: '1px solid #555', borderRadius: '5px', fontSize: '12px' }}
                        />
                      </label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ flex: 1, fontSize: '10px', color: '#777' }}>{hint}</span>
                        <button
                          type="submit"
                          disabled={settingsSaving}
                          data-testid={`admin-setting-save-${name}`}
                          style={{ padding: '6px 10px', backgroundColor: settingsSaving ? '#374151' : '#1d4ed8', border: 'none', borderRadius: '5px', color: '#fff', fontSize: '11px', fontWeight: 'bold', cursor: settingsSaving ? 'wait' : 'pointer' }}
                        >
                          {settingsSaving ? APP_SETTINGS_COPY[lang].saving : APP_SETTINGS_COPY[lang].save}
                        </button>
                      </div>
                    </form>
                  ))}
                  {settingsError && <p role="alert" style={{ margin: 0, fontSize: '11px', color: '#fca5a5' }}>{settingsError}</p>}
                  {settingsNotice && <p role="status" style={{ margin: 0, fontSize: '11px', color: '#86efac' }}>{settingsNotice}</p>}
                </div>
          </div>
        </div>
      )}

      {showGiftSpinDialog && isAdmin && (
        <div
          onClick={() => { if (!giftSpinSaving) setShowGiftSpinDialog(false); }}
          style={{ position: 'fixed', inset: 0, zIndex: 11000, backgroundColor: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <form
            role="dialog"
            aria-label={GIFT_SPIN_COPY[lang].title}
            data-testid="gift-spin-dialog"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(event) => { event.preventDefault(); void handleGiftSpinsSubmit(); }}
            style={{ width: '100%', maxWidth: '360px', backgroundColor: '#1e1e1e', border: '1px solid #444', borderRadius: '12px', boxShadow: '0 10px 40px rgba(0,0,0,0.7)', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}
          >
            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold', color: '#ffe082' }}>
              🎡 {GIFT_SPIN_COPY[lang].title}
            </h2>

            {/* One row: tickets per user, then how many users. 0 recipients
                means every eligible user. */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
              <label style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12px', color: '#bbb' }}>
                {GIFT_SPIN_COPY[lang].amount}
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step={1}
                  value={giftSpinAmount}
                  onChange={(event) => setGiftSpinAmount(event.target.value)}
                  aria-label={GIFT_SPIN_COPY[lang].amount}
                  data-testid="gift-spin-amount"
                  style={{ padding: '9px 10px', backgroundColor: '#121212', color: '#fff', border: '1px solid #555', borderRadius: '6px', fontSize: '14px' }}
                />
                <span style={{ fontSize: '11px', color: '#888' }}>{GIFT_SPIN_COPY[lang].amountHint}</span>
              </label>

              <label style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12px', color: '#bbb' }}>
                {GIFT_SPIN_COPY[lang].recipients}
                <input
                  type="number"
                  min={0}
                  max={100000}
                  step={1}
                  value={giftSpinRecipients}
                  onChange={(event) => setGiftSpinRecipients(event.target.value)}
                  aria-label={GIFT_SPIN_COPY[lang].recipients}
                  data-testid="gift-spin-recipients"
                  style={{ padding: '9px 10px', backgroundColor: '#121212', color: '#fff', border: '1px solid #555', borderRadius: '6px', fontSize: '14px' }}
                />
                <span style={{ fontSize: '11px', color: '#888' }}>{GIFT_SPIN_COPY[lang].recipientsHint}</span>
              </label>
            </div>

            <label style={{display:'flex',flexDirection:'column',gap:'4px',fontSize:'12px',color:'#bbb'}}>Gift type
              <select value={giftKind} onChange={e=>setGiftKind(e.target.value as any)} data-testid="gift-kind" style={{padding:'9px',background:'#2a2a2a',color:'#fff',border:'1px solid #444',borderRadius:'6px'}}>
                <option value="tickets">Tickets</option><option value="vip">VIP</option><option value="edit_profile">Edit profile</option>
              </select></label>
            <label style={{display:'flex',flexDirection:'column',gap:'4px',fontSize:'12px',color:'#bbb'}}>Duration (claim window{giftKind==='vip'?' + VIP length':''})
              <select value={giftDuration} onChange={e=>setGiftDuration(e.target.value)} data-testid="gift-duration" style={{padding:'9px',background:'#2a2a2a',color:'#fff',border:'1px solid #444',borderRadius:'6px'}}>
                <option value="1">1 day</option><option value="3">3 days</option><option value="7">1 wk</option><option value="14">2 wks</option><option value="30">1m</option><option value="90">3m</option><option value="180">6m</option><option value="365">1yr</option>
              </select></label>
            <label style={{display:'flex',flexDirection:'column',gap:'4px',fontSize:'12px',color:'#bbb'}}>Specific username (optional)
              <input value={giftUsername} onChange={e=>setGiftUsername(e.target.value)} placeholder="@username" data-testid="gift-username" style={{padding:'9px',background:'#2a2a2a',color:'#fff',border:'1px solid #444',borderRadius:'6px'}} /></label>
            {giftEvents.length>0 && <div style={{fontSize:'11px',color:'#aaa'}}><b>Last 10 accepted / ticket gained or used</b>{giftEvents.map((e,i)=><div key={i}>@{e.username||e.tg_id} · {e.kind} · {new Date(e.created_at).toLocaleString()}</div>)}</div>}
            {giftSpinError && (
              <p role="alert" style={{ margin: 0, fontSize: '12px', color: '#fca5a5' }}>{giftSpinError}</p>
            )}

            <div style={{ display: 'flex', gap: '8px', marginTop: '2px' }}>
              <button
                type="button"
                onClick={() => setShowGiftSpinDialog(false)}
                disabled={giftSpinSaving}
                style={{ flex: 1, padding: '11px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '8px', color: '#ddd', fontSize: '13px', cursor: giftSpinSaving ? 'not-allowed' : 'pointer' }}
              >
                {GIFT_SPIN_COPY[lang].cancel}
              </button>
              <button
                type="submit"
                disabled={giftSpinSaving}
                data-testid="gift-spin-confirm"
                style={{ flex: 1, padding: '11px', backgroundColor: giftSpinSaving ? '#3f3f46' : '#f5c518', border: 'none', borderRadius: '8px', color: '#1a1a2e', fontSize: '13px', fontWeight: 800, cursor: giftSpinSaving ? 'wait' : 'pointer' }}
              >
                {giftSpinSaving ? GIFT_SPIN_COPY[lang].working : GIFT_SPIN_COPY[lang].confirm}
              </button>
            </div>
          </form>
        </div>
      )}

      {showRolesModal && (
        <div onClick={() => setShowRolesModal(false)} style={{ position: 'fixed', inset: 0, zIndex: 3000, backgroundColor: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '420px', maxHeight: '80vh', display: 'flex', flexDirection: 'column', backgroundColor: '#1e1e1e', border: '1px solid #444', borderRadius: '12px', boxShadow: '0 10px 40px rgba(0,0,0,0.7)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid #333' }}>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold', color: '#fff' }}>{t('adminVipList')}</h2>
              <button type="button" onClick={() => setShowRolesModal(false)} style={{ background: 'none', border: 'none', color: '#888', fontSize: '22px', cursor: 'pointer', lineHeight: 1 }} aria-label={t('close')}>×</button>
            </div>

            <div style={{ padding: '12px 16px', borderBottom: '1px solid #333', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <input value={newRoleUsername} onChange={(e) => setNewRoleUsername(e.target.value)} placeholder={t('roleUsernamePlaceholder')} style={{ width: '100%', boxSizing: 'border-box', padding: '9px 10px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '6px', color: '#fff', fontSize: '13px' }} />
              <div style={{ display: 'flex', gap: '8px' }}>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'admin' | 'vip')}
                  aria-label={t('roleTypeLabel')}
                  data-testid="select-role-type"
                  style={{ flex: 1, minWidth: 0, padding: '9px 10px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '6px', color: '#fff', fontSize: '13px' }}
                >
                  <option value="vip">{t('vip')}</option>
                  <option value="admin">{t('admin')}</option>
                </select>
                <select
                  value={newRole === 'vip' ? newRoleDuration : 'none'}
                  onChange={(e) => setNewRoleDuration(e.target.value as VipRoleDuration)}
                  disabled={newRole !== 'vip'}
                  aria-label={t('vipDurationLabel')}
                  data-testid="select-role-duration"
                  style={{ flex: 1, minWidth: 0, padding: '9px 10px', backgroundColor: newRole === 'vip' ? '#2a2a2a' : '#1a1a1a', border: '1px solid #444', borderRadius: '6px', color: newRole === 'vip' ? '#fff' : '#777', fontSize: '13px' }}
                >
                  <option value="1_day">{t('period_1d')}</option>
                  <option value="1_week">{t('period_1w')}</option>
                  <option value="1_month">{t('period_1mo')}</option>
                  <option value="1_year">{t('period_1y')}</option>
                  <option value="none">{t('noExpiry')}</option>
                </select>
                <button type="button" onClick={handleAddRole} style={{ padding: '9px 16px', backgroundColor: '#1d4ed8', border: '1px solid #1d4ed8', borderRadius: '6px', color: '#fff', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' }}>{t('addRole')}</button>
              </div>
            </div>

            <div style={{padding:'10px 16px',borderBottom:'1px solid #333',display:'flex',flexDirection:'column',gap:'8px'}}>
              <b style={{color:'#ffe082',fontSize:'13px'}}>🎁 Gift VIP</b>
              <div style={{display:'flex',gap:'8px',alignItems:'flex-end'}}>
                <label style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:'3px',fontSize:'10px',color:'#aaa'}}>the next X users, 0 for all
                  <input type="number" min={0} value={giftSpinRecipients} onChange={e=>setGiftSpinRecipients(e.target.value)} aria-label="the next X users, 0 for all" placeholder="0" style={{width:'100%',boxSizing:'border-box',padding:'8px',background:'#2a2a2a',color:'#fff',border:'1px solid #444',borderRadius:'6px'}} />
                </label>
                <label style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:'3px',fontSize:'10px',color:'#aaa'}}>who log in within:
                  <select value={giftDuration} onChange={e=>setGiftDuration(e.target.value)} aria-label="who log in within" style={{width:'100%',boxSizing:'border-box',padding:'8px',background:'#2a2a2a',color:'#fff',border:'1px solid #444',borderRadius:'6px'}}>
                    <option value="1">1 day</option><option value="3">3 days</option><option value="7">1 wk</option><option value="14">2 wks</option><option value="30">1m</option><option value="90">3m</option><option value="180">6m</option><option value="365">1yr</option>
                  </select>
                </label>
                <label style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:'3px',fontSize:'10px',color:'#aaa'}}>duration of VIP
                  <select value={giftVipDuration} onChange={e=>setGiftVipDuration(e.target.value)} aria-label="duration of VIP" data-testid="gift-vip-duration" style={{width:'100%',boxSizing:'border-box',padding:'8px',background:'#2a2a2a',color:'#fff',border:'1px solid #444',borderRadius:'6px'}}>
                    <option value="1">1 day</option><option value="3">3 days</option><option value="7">1 week</option><option value="30">1 month</option><option value="90">3 months</option><option value="180">6 months</option><option value="365">1 year</option>
                  </select>
                </label>
              </div>
              <button type="button" onClick={async()=>{try{await workerPost('/api/admin/gifts',{kind:'vip',amount:1,cap:Number(giftSpinRecipients)||0,durationDays:Number(giftDuration),vipDurationDays:Number(giftVipDuration)});alert('VIP gift created — popup on login, claim on close.');}catch(e){alert(formatAdminFailure(e,'Gift failed'));}}} style={{padding:'9px',background:'#6b5310',color:'#ffe082',border:'1px solid #f5c518',borderRadius:'6px',fontWeight:'bold',cursor:'pointer'}}>Gift VIP</button>
              {giftEvents.length>0 && <div style={{fontSize:'11px',color:'#aaa'}}><b>Last 10</b>{giftEvents.map((e,i)=><div key={i}>@{e.username||e.tg_id} · {e.kind}</div>)}</div>}
            </div>
            <div style={{ overflowY: 'auto', padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px', backgroundColor: '#232323', border: '1px solid #333', borderRadius: '8px', opacity: 0.55 }}>
                <span style={{ fontSize: '13px', color: '#aaa' }}>@mileschan852 <span style={{ fontSize: '11px', color: '#f5c518' }}>· {t('owner')}</span></span>
                <span style={{ fontSize: '11px', color: '#666' }}>{t('admin')}</span>
              </div>
              {rolesLoading && <div role="status" style={{ fontSize: '12px', color: '#aaa', textAlign: 'center', padding: '10px' }}>{t('loading')}</div>}
              {rolesLoadError && (
                <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: '#fca5a5', fontSize: '12px', padding: '10px' }}>
                  <span>{rolesLoadError}</span>
                  <button type="button" onClick={() => void loadRoles()} style={{ padding: '4px 8px', border: '1px solid #555', borderRadius: '5px', background: '#2a2a2a', color: '#fff', cursor: 'pointer' }}>{t('refresh')}</button>
                </div>
              )}
              {!rolesLoading && !rolesLoadError && roles
                .filter((r) => (r.username || '').toLowerCase() !== 'mileschan852')
                .map((r) => (
                  <div key={r.username} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px', backgroundColor: '#232323', border: '1px solid #333', borderRadius: '8px' }}>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, fontSize: '13px', color: '#fff' }}>
                      <span>@{r.username} <span style={{ fontSize: '11px', color: r.role === 'admin' ? '#4ade80' : (r.expired ? '#888' : '#f5c518') }}>· {r.role === 'admin' ? t('admin') : t('vip')}</span></span>
                      {r.role === 'vip' && (
                        <span style={{ fontSize: '10px', color: r.expired ? '#888' : '#999' }} data-testid={`role-expiry-${r.username}`}>
                          {r.expiresAt
                            ? `${r.expired ? t('vipExpired') : t('vipExpires')} ${new Date(r.expiresAt).toLocaleDateString()}`
                            : t('vipNoExpiry')}
                        </span>
                      )}
                    </span>
                    <button type="button" onClick={() => handleRemoveRole(r.username)} style={{ padding: '4px 10px', backgroundColor: '#7f1d1d', border: '1px solid #991b1b', borderRadius: '6px', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>{t('removeRole')}</button>
                  </div>
                ))}
              {!rolesLoading && !rolesLoadError && roles.filter((r) => (r.username || '').toLowerCase() !== 'mileschan852').length === 0 && (
                <div style={{ fontSize: '12px', color: '#777', textAlign: 'center', padding: '10px' }}>{t('noRolesYet')}</div>
              )}
            </div>
          </div>
        </div>
      )}


      {showSpinOddsModal && isAdmin && (
        <div onClick={() => setShowSpinOddsModal(false)} style={{ position: 'fixed', inset: 0, zIndex: 10001, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px' }}>
          <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Spinwheel prize chances" data-testid="spin-odds-modal" style={{ width: '100%', maxWidth: '420px', maxHeight: '85vh', overflowY: 'auto', backgroundColor: '#1e1e1e', border: '1px solid #444', borderRadius: '12px', padding: '14px' }}>
            <h2 style={{ margin: '0 0 6px', fontSize: '16px', color: '#fff' }}>Spinwheel prize chances</h2>
            <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#aaa' }}>Chance % for each outcome. Total at most 100%; the remainder is no prize.</p>
            {DEFAULT_SPIN_ODDS.map((slice, index) => (
              <div key={index} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '5px 0' }}>
                <span style={{ fontSize: '13px', color: '#eee' }}>{({ vip: 'VIP', hide_age: 'Hide age', filter: 'Filter', invisible: 'Invisible' } as Record<string, string>)[slice.prize] || slice.prize} · {slice.durationDays}d</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#aaa', fontSize: '13px' }}>
                  <input type="number" min={0} max={100} step={0.1} value={spinOddsDraft[index] ?? ''} onChange={(e) => { const next = [...spinOddsDraft]; next[index] = e.target.value; setSpinOddsDraft(next); setSpinOddsSaved(false); }} aria-label={`Chance for ${slice.prize} ${slice.durationDays} days`} style={{ width: '72px', padding: '6px', background: '#2a2a2a', border: '1px solid #555', borderRadius: '5px', color: '#fff', textAlign: 'right' }} />%
                </span>
              </div>
            ))}
            {(() => { const total = spinOddsDraft.reduce((sum, v) => sum + (Number(v) || 0), 0); return (
              <p style={{ fontSize: '13px', color: total > 100 ? '#fca5a5' : '#aaa', margin: '10px 0' }}>Total {total.toFixed(1)}% · No prize {Math.max(0, 100 - total).toFixed(1)}%</p>
            ); })()}
            {spinOddsError && <p role="alert" style={{ color: '#fca5a5', fontSize: '13px' }}>{spinOddsError}</p>}
            {spinOddsSaved && <p style={{ color: '#86efac', fontSize: '13px' }}>Saved. New chances apply to the next spin.</p>}
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              <button type="button" onClick={() => void handleSaveSpinOdds()} disabled={spinOddsSaving} style={{ flex: 1, padding: '10px', backgroundColor: '#2563eb', border: 'none', borderRadius: '6px', color: '#fff', cursor: 'pointer', fontSize: '14px' }}>{spinOddsSaving ? 'Saving…' : 'Save chances'}</button>
              <button type="button" onClick={() => setShowSpinOddsModal(false)} style={{ padding: '10px 14px', backgroundColor: '#2a2a2a', border: '1px solid #444', borderRadius: '6px', color: '#fff', cursor: 'pointer', fontSize: '14px' }}>{t('close')}</button>
            </div>
          </div>
        </div>
      )}
      {showBlockedModal && isAdmin && (
        <div onClick={() => setShowBlockedModal(false)} style={{ position: 'fixed', inset: 0, zIndex: 3000, backgroundColor: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Blocked accounts" data-testid="blocked-accounts-modal" style={{ width: '100%', maxWidth: '420px', maxHeight: '80vh', display: 'flex', flexDirection: 'column', backgroundColor: '#1e1e1e', border: '1px solid #444', borderRadius: '12px', boxShadow: '0 10px 40px rgba(0,0,0,0.7)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid #333' }}>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold', color: '#fff' }}>Blocked accounts</h2>
              <button type="button" onClick={() => setShowBlockedModal(false)} style={{ background: 'none', border: 'none', color: '#888', fontSize: '22px', cursor: 'pointer', lineHeight: 1 }} aria-label={t('close')}>×</button>
            </div>
            <div style={{ overflowY: 'auto', padding: '12px 16px 16px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <p style={{ margin: '0 0 4px', fontSize: '11px', color: '#999' }}>Unblocking resets the profile; the account must complete it again.</p>
              {blockedLoading && <div role="status" style={{ fontSize: '12px', color: '#aaa', textAlign: 'center', padding: '10px' }}>{t('loading')}</div>}
              {blockedError && (
                <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: '#fca5a5', fontSize: '12px', padding: '10px' }}>
                  <span>{blockedError}</span>
                  <button type="button" onClick={() => void loadBlockedAccounts()} style={{ padding: '4px 8px', border: '1px solid #555', borderRadius: '5px', background: '#2a2a2a', color: '#fff', cursor: 'pointer' }}>{t('refresh')}</button>
                </div>
              )}
              {!blockedLoading && blockedAccounts.map((account) => (
                <div key={account.id} data-testid={`blocked-account-${account.id}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '10px', backgroundColor: '#232323', border: '1px solid #333', borderRadius: '8px' }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '13px', color: '#fff' }}>
                    {account.id}
                    {account.username ? <span style={{ fontSize: '11px', color: '#999' }}> · @{account.username}</span> : null}
                  </span>
                  <button type="button" disabled={unblockingId !== null} onClick={() => void handleUnblockAccount(account.id)} data-testid={`unblock-${account.id}`} style={{ flexShrink: 0, padding: '4px 10px', backgroundColor: '#166534', border: '1px solid #15803d', borderRadius: '6px', color: '#fff', fontSize: '12px', cursor: unblockingId !== null ? 'wait' : 'pointer' }}>
                    {unblockingId === account.id ? 'Unblocking…' : 'Unblock'}
                  </button>
                </div>
              ))}
              {!blockedLoading && !blockedError && blockedAccounts.length === 0 && (
                <div style={{ fontSize: '12px', color: '#777', textAlign: 'center', padding: '10px' }}>No blocked accounts.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {showPaymentReview && isAdmin && (
        <Suspense
          fallback={
            <div
              role="status"
              aria-live="polite"
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 3100,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'rgba(0,0,0,0.75)',
                color: '#fff',
              }}
            >
              {paymentReviewCopy[lang].loading}
            </div>
          }
        >
          <PaymentReviewPanel
          payments={paymentRecords}
          hasMore={paymentsHasMore}
          loading={paymentsLoading}
          error={paymentsError}
          search={paymentsSearch}
          passLookup={passLookupResult}
          passLookupLoading={passLookupLoading}
          passLookupError={passLookupError}
          passLookupSearch={passLookupSearch}
          passLookupSearchBy={passLookupSearchBy}
          copy={paymentReviewCopy[lang]}
          formatDate={(value) => new Intl.DateTimeFormat(lang, {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'Asia/Hong_Kong',
          }).format(new Date(value))}
          onSearchChange={setPaymentsSearch}
          onSearch={() => void loadAdminPayments(paymentsSearch, 0, false)}
          onPassLookupSearchChange={(value) => {
            passPaymentLookupRequestRef.current += 1;
            setPassLookupSearch(value);
            setPassLookupLoading(false);
            setPassLookupError('');
            setPassLookupResult(null);
          }}
          onPassLookupSearchByChange={(value) => {
            passPaymentLookupRequestRef.current += 1;
            setPassLookupSearchBy(value);
            setPassLookupLoading(false);
            setPassLookupError('');
            setPassLookupResult(null);
          }}
          onPassLookup={() => void loadPassPaymentLookup(
            passLookupSearch,
            passLookupSearchBy,
          )}
          onRefresh={() => void loadAdminPayments(paymentsSearch, 0, false)}
          onLoadMore={() => void loadAdminPayments(
            paymentsSearch,
            paymentRecords.length,
            true,
          )}
          onClose={closePaymentReview}
          />
        </Suspense>
      )}

      {isReady && rewardNotice && rewardNoticeItems.length > 0 && (
        <VipGrantNoticeDialog
          title={vipGrantCopy[lang].popupTitle}
          body={rewardNotice.profileUpdateOfferAt || rewardNotice.giftCampaigns.some(g=>g.kind==='edit_profile')
            ? PROFILE_UPDATE_OFFER_COPY[lang].body
            : rewardNotice.vipGrants.length > 0
              ? vipGrantCopy[lang].popupBodyVip
              : vipGrantCopy[lang].popupBody}
          rewards={rewardNoticeItems}
          confirmLabel={vipGrantCopy[lang].popupConfirm}
          retryLabel={vipGrantCopy[lang].popupRetry}
          confirmingLabel={vipGrantCopy[lang].popupSaving}
          confirming={vipGrantAcknowledging}
          errorMessage={profileUpdateOfferError || vipGrantAcknowledgementError}
          profileOffer={rewardNotice.profileUpdateOfferAt || rewardNotice.giftCampaigns.some(g=>g.kind==='edit_profile') ? {
            useNowLabel: PROFILE_UPDATE_OFFER_COPY[lang].useNow,
            forfeitLabel: PROFILE_UPDATE_OFFER_COPY[lang].forfeit,
          } : null}
          onConfirm={handleAcknowledgeRewards}
          onUseNow={() => { void handleProfileUpdateOfferDecision('use_now'); }}
          onForfeit={() => { void handleProfileUpdateOfferDecision('forfeit'); }}
          onDismiss={() => {
            if (!rewardNotice.profileUpdateOfferAt && !rewardNotice.giftCampaigns.some(g=>g.kind==='edit_profile')) void handleAcknowledgeRewards();
          }}
        />
      )}
      {knownBlockingOverlay}
    </div>
  );
}

