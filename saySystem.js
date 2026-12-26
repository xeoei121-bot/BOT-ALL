const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  PermissionsBitField,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder
} = require('discord.js');

// ====== إعدادات النظام ======
const SAY_CHANNEL_ID = '1495466678136606942'; // الروم المسموح فيه إرسال اللوحة الثابتة واستخدامها
const TITANIUM_LOGO_URL = 'https://www.image2url.com/r2/default/gifs/1798286799297-98d4c1e7-0a72-4acb-9d1f-2cf747a47728.gif'; // رابط مباشر لشعار تيتانيوم
const TITANIUM_COLOR = 0x1b3b32;

// حط هنا آيديات الرتب المسموح لها فقط (بدون أي فحص صلاحيات)
const ALLOWED_ROLE_IDS = [
  '1495462892026200104'
  // 'آيدي_الرتبة_المسموحة_2'
];

const PANEL_CUSTOM_IDS = {
  OPEN_MODAL: 'titanium_say_panel_open',
  EDIT_MODAL_BTN: 'titanium_say_edit_btn',
  MENTION_MENU_BTN: 'titanium_say_mention_btn',
  MENTION_USER_SELECT: 'titanium_say_mention_user',
  MENTION_SEARCH_BTN: 'titanium_say_mention_search_btn',
  MENTION_SEARCH_SELECT: 'titanium_say_mention_search_select',
  MENTION_EVERYONE: 'titanium_say_mention_everyone',
  MENTION_HERE: 'titanium_say_mention_here',
  PAGE_SELECT: 'titanium_say_page_select',
  PREV_PAGE: 'titanium_say_prev_page',
  NEXT_PAGE: 'titanium_say_next_page',
  SEARCH_BTN: 'titanium_say_search_btn',
  SEND_BTN: 'titanium_say_send_btn',
  CANCEL_BTN: 'titanium_say_cancel_btn'
};

const PAGE_SIZE = 25;
const PENDING_DRAFTS = new Map();
const DRAFT_TTL_MS = 15 * 60 * 1000;

function hasAllowedRole(member) {
  if (!member?.roles?.cache || ALLOWED_ROLE_IDS.length === 0) return false;
  return member.roles.cache.some((role) => ALLOWED_ROLE_IDS.includes(role.id));
}

function cleanupExpiredDrafts() {
  const now = Date.now();
  for (const [key, draft] of PENDING_DRAFTS.entries()) {
    if (now > draft.expiresAt) {
      PENDING_DRAFTS.delete(key);
    }
  }
}

function applyMentionToDraft(draft, mentionToken) {
  if (!draft.content) draft.content = '';
  const placeholderRegex = /@?منشن/;

  if (placeholderRegex.test(draft.content)) {
    draft.content = draft.content.replace(placeholderRegex, mentionToken);
  } else {
    draft.content = `${draft.content.trim()} ${mentionToken}`.trim();
  }
}

async function searchMembersAndRoles(guild, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return [];

  if (guild.members.cache.size < guild.memberCount) {
    await guild.members.fetch().catch(() => null);
  }

  const memberMatches = guild.members.cache
    .filter((m) => {
      if (m.user.bot) return false;
      return (
        m.user.username.toLowerCase().includes(q) ||
        m.user.globalName?.toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        m.id === q
      );
    })
    .first(15)
    .map((m) => ({
      label: `👤 ${m.displayName}`.slice(0, 100),
      description: `@${m.user.username}`.slice(0, 100),
      value: `user:${m.id}`
    }));

  const roleMatches = guild.roles.cache
    .filter((r) => !r.managed && r.id !== guild.id && (r.name.toLowerCase().includes(q) || r.id === q))
    .first(10)
    .map((r) => ({
      label: `🛡️ ${r.name}`.slice(0, 100),
      description: 'رتبة',
      value: `role:${r.id}`
    }));

  return [...memberMatches, ...roleMatches].slice(0, 25);
}

function getGuildTextChannels(guild, searchQuery = '') {
  const q = (searchQuery || '').trim().toLowerCase();

  return guild.channels.cache
    .filter((ch) => {
      const isValidType = ch.type === ChannelType.GuildText || ch.type === ChannelType.GuildAnnouncement;
      if (!isValidType) return false;
      if (!q) return true;
      return ch.name.toLowerCase().includes(q) || ch.id === q;
    })
    .sort((a, b) => {
      const posA = (a.parent?.rawPosition ?? -1) * 1000 + a.rawPosition;
      const posB = (b.parent?.rawPosition ?? -1) * 1000 + b.rawPosition;
      return posA - posB;
    })
    .map((ch) => ({
      id: ch.id,
      name: ch.name,
      categoryName: ch.parent?.name || 'بدون كاتيجوري'
    }));
}

function buildPanelEmbed() {
  const embed = new EmbedBuilder()
    .setColor(TITANIUM_COLOR)
    .setTitle('لوحة إرسال الرسائل')
    .setDescription(
      'لإرسال رسائل باسم البوت إلى أي روم:\n\n' +
        '1. اضغط **كتابة رسالة** (يمكنك كتابة `@منشن` في المكان المطلوب).\n' +
        '2. تنقّل بين الصفحات (أو ابحث) واختر الروم.\n' +
        '3. استخدم **منشن** أو **تعديل الرسالة** ثم اضغط **إرسال**.'
    )
    .setFooter({ text: 'Titanium' });

  if (TITANIUM_LOGO_URL && TITANIUM_LOGO_URL.startsWith('http')) {
    embed.setThumbnail(TITANIUM_LOGO_URL);
  }

  return embed;
}

function buildPanelComponents() {
  const openBtn = new ButtonBuilder()
    .setCustomId(PANEL_CUSTOM_IDS.OPEN_MODAL)
    .setLabel('كتابة رسالة')
    .setStyle(ButtonStyle.Primary);

  return [new ActionRowBuilder().addComponents(openBtn)];
}

function buildDraftMessageContent(draft, totalPages, currentPage) {
  const quoted = (draft.content || '').replace(/\n/g, '\n> ');
  const selectedText = draft.channelId ? `<#${draft.channelId}>` : 'لم يُحدد بعد';
  const filterText = draft.searchQuery ? ` | بحث: \`${draft.searchQuery}\`` : '';

  return (
    `**الرسالة جاهزة:**\n> ${quoted}\n\n` +
    `الروم المحدد: ${selectedText}\n` +
    `الصفحة: **${currentPage + 1} / ${Math.max(totalPages, 1)}**${filterText}`
  );
}

function buildDraftComponents(draftKey, draft, guild) {
  const channels = getGuildTextChannels(guild, draft.searchQuery);
  const totalPages = Math.max(1, Math.ceil(channels.length / PAGE_SIZE));
  const page = Math.min(Math.max(draft.page || 0, 0), totalPages - 1);
  draft.page = page;

  const slice = channels.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.PAGE_SELECT}:${draftKey}`)
    .setPlaceholder(
      slice.length > 0
        ? `اختر الروم (صفحة ${page + 1} من ${totalPages})...`
        : 'لا توجد رومات مطابقة'
    )
    .setDisabled(slice.length === 0);

  if (slice.length > 0) {
    selectMenu.addOptions(
      slice.map((ch) => ({
        label: `#${ch.name}`.slice(0, 100),
        description: ch.categoryName.slice(0, 100),
        value: ch.id,
        default: ch.id === draft.channelId
      }))
    );
  }

  const prevBtn = new ButtonBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.PREV_PAGE}:${draftKey}`)
    .setLabel('السابق')
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(page <= 0);

  const nextBtn = new ButtonBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.NEXT_PAGE}:${draftKey}`)
    .setLabel('التالي')
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(page >= totalPages - 1);

  const searchBtn = new ButtonBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.SEARCH_BTN}:${draftKey}`)
    .setLabel('بحث')
    .setStyle(ButtonStyle.Secondary);

  const editBtn = new ButtonBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.EDIT_MODAL_BTN}:${draftKey}`)
    .setLabel('تعديل الرسالة')
    .setStyle(ButtonStyle.Primary);

  const mentionBtn = new ButtonBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.MENTION_MENU_BTN}:${draftKey}`)
    .setLabel('منشن')
    .setStyle(ButtonStyle.Secondary);

  const sendBtn = new ButtonBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.SEND_BTN}:${draftKey}`)
    .setLabel('إرسال')
    .setStyle(ButtonStyle.Success)
    .setDisabled(!draft.content || !draft.channelId);

  const cancelBtn = new ButtonBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.CANCEL_BTN}:${draftKey}`)
    .setLabel('إلغاء')
    .setStyle(ButtonStyle.Danger);

  return {
    totalPages,
    page,
    components: [
      new ActionRowBuilder().addComponents(selectMenu),
      new ActionRowBuilder().addComponents(prevBtn, nextBtn, searchBtn),
      new ActionRowBuilder().addComponents(editBtn, mentionBtn, sendBtn, cancelBtn)
    ]
  };
}

function initSaySystem(client) {
  if (client.__saySystemInitialized) return;
  client.__saySystemInitialized = true;

  // 1) إرسال اللوحة الثابتة في الروم المحدد فقط
  client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;
    if (message.channel.id !== SAY_CHANNEL_ID) return;

    const cmd = message.content.trim().split(/\s+/)[0]?.toLowerCase();
    if (cmd !== '!saypanel' && cmd !== '!say') return;

    if (!hasAllowedRole(message.member)) return;

    await message.delete().catch(() => {});

    await message.channel.send({
      embeds: [buildPanelEmbed()],
      components: buildPanelComponents()
    });
  });

  // 2) التفاعلات
  client.on('interactionCreate', async (interaction) => {
    if (!interaction.guild) return;

    cleanupExpiredDrafts();

    // فتح نافذة كتابة الرسالة لأول مرة
    if (interaction.isButton() && interaction.customId === PANEL_CUSTOM_IDS.OPEN_MODAL) {
      if (interaction.channelId !== SAY_CHANNEL_ID) {
        return interaction.reply({ content: '❌ هذه اللوحة تعمل في الروم المحدد فقط.', ephemeral: true }).catch(() => {});
      }

      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا الزر للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = `${interaction.user.id}_${Date.now()}`;
      PENDING_DRAFTS.set(draftKey, {
        authorId: interaction.user.id,
        guildId: interaction.guild.id,
        content: null,
        channelId: null,
        page: 0,
        searchQuery: '',
        expiresAt: Date.now() + DRAFT_TTL_MS
      });

      const modal = new ModalBuilder()
        .setCustomId(`titanium_say_modal:${draftKey}`)
        .setTitle('كتابة رسالة باسم البوت');

      const input = new TextInputBuilder()
        .setCustomId('titanium_say_text')
        .setLabel('الرسالة')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('اكتب الرسالة هنا... (استخدم @منشن لتحديد شخص/رتبة/everyone لاحقاً)')
        .setRequired(true)
        .setMaxLength(2000);

      modal.addComponents(new ActionRowBuilder().addComponents(input));
      await interaction.showModal(modal).catch(() => {});
      return;
    }

    // فتح نافذة تعديل الرسالة مع إبقاء النص الحالي
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.EDIT_MODAL_BTN}:`)) {
      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا النظام للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      const modal = new ModalBuilder()
        .setCustomId(`titanium_say_edit_modal:${draftKey}`)
        .setTitle('تعديل الرسالة');

      const input = new TextInputBuilder()
        .setCustomId('titanium_say_text')
        .setLabel('الرسالة')
        .setStyle(TextInputStyle.Paragraph)
        .setValue((draft.content || '').slice(0, 2000))
        .setRequired(true)
        .setMaxLength(2000);

      modal.addComponents(new ActionRowBuilder().addComponents(input));
      await interaction.showModal(modal).catch(() => {});
      return;
    }

    // فتح قائمة المنشن (اختيار شخص / بحث بالاسم / everyone / here)
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.MENTION_MENU_BTN}:`)) {
      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا النظام للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);
      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      const userSelect = new UserSelectMenuBuilder()
        .setCustomId(`${PANEL_CUSTOM_IDS.MENTION_USER_SELECT}:${draftKey}`)
        .setPlaceholder('اختر شخصاً للمنشن...')
        .setMinValues(1)
        .setMaxValues(1);

      const searchMentionBtn = new ButtonBuilder()
        .setCustomId(`${PANEL_CUSTOM_IDS.MENTION_SEARCH_BTN}:${draftKey}`)
        .setLabel('بحث عن شخص / رتبة')
        .setStyle(ButtonStyle.Primary);

      const everyoneBtn = new ButtonBuilder()
        .setCustomId(`${PANEL_CUSTOM_IDS.MENTION_EVERYONE}:${draftKey}`)
        .setLabel('@everyone')
        .setStyle(ButtonStyle.Danger);

      const hereBtn = new ButtonBuilder()
        .setCustomId(`${PANEL_CUSTOM_IDS.MENTION_HERE}:${draftKey}`)
        .setLabel('@here')
        .setStyle(ButtonStyle.Secondary);

      await interaction.reply({
        content: 'اختر نوع المنشن (سيستبدل أول `منشن` في رسالتك):',
        components: [
          new ActionRowBuilder().addComponents(userSelect),
          new ActionRowBuilder().addComponents(searchMentionBtn, everyoneBtn, hereBtn)
        ],
        ephemeral: true
      }).catch(() => {});
      return;
    }

    // فتح نافذة البحث عن عضو أو رتبة للمنشن
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.MENTION_SEARCH_BTN}:`)) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);
      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      const modal = new ModalBuilder()
        .setCustomId(`titanium_say_mention_search_modal:${draftKey}`)
        .setTitle('بحث عن منشن');

      const input = new TextInputBuilder()
        .setCustomId('titanium_say_mention_query')
        .setLabel('اسم العضو أو الرتبة')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('مثال: go0 أو الإدارة')
        .setRequired(true)
        .setMaxLength(100);

      modal.addComponents(new ActionRowBuilder().addComponents(input));
      await interaction.showModal(modal).catch(() => {});
      return;
    }

    // تنفيذ البحث وعرض النتائج في قائمة منسدلة
    if (interaction.isModalSubmit() && interaction.customId.startsWith('titanium_say_mention_search_modal:')) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);
      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      const query = interaction.fields.getTextInputValue('titanium_say_mention_query').trim();
      const results = await searchMembersAndRoles(interaction.guild, query);

      if (results.length === 0) {
        return interaction.update({
          content: `❌ لا توجد نتائج مطابقة لـ \`${query}\`. جرّب اسماً آخر أو استخدم قائمة الأعضاء.`,
          components: []
        }).catch(() => {});
      }

      const menu = new StringSelectMenuBuilder()
        .setCustomId(`${PANEL_CUSTOM_IDS.MENTION_SEARCH_SELECT}:${draftKey}`)
        .setPlaceholder('اختر النتيجة لإدراج المنشن...')
        .addOptions(results);

      await interaction.update({
        content: `نتائج البحث عن \`${query}\`:`,
        components: [new ActionRowBuilder().addComponents(menu)]
      }).catch(() => {});
      return;
    }

    // إدراج نتيجة البحث (عضو أو رتبة)
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.MENTION_SEARCH_SELECT}:`)) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);
      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      const [type, id] = interaction.values[0].split(':');
      const token = type === 'role' ? `<@&${id}>` : `<@${id}>`;
      applyMentionToDraft(draft, token);
      draft.expiresAt = Date.now() + DRAFT_TTL_MS;

      await interaction.update({
        content: `✅ تم إدراج ${token}. ارجع للمسودة للمعاينة أو أضف منشناً آخر.`,
        components: []
      }).catch(() => {});
      return;
    }

    // اختيار شخص من القائمة المدمجة
    if (interaction.isUserSelectMenu() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.MENTION_USER_SELECT}:`)) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);
      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      const userId = interaction.values[0];
      applyMentionToDraft(draft, `<@${userId}>`);
      draft.expiresAt = Date.now() + DRAFT_TTL_MS;

      await interaction.update({
        content: `✅ تم إدراج منشن <@${userId}>. ارجع للمسودة للمعاينة أو أضف منشناً آخر.`,
        components: []
      }).catch(() => {});
      return;
    }

    // إدراج @everyone
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.MENTION_EVERYONE}:`)) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);
      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      applyMentionToDraft(draft, '@everyone');
      draft.expiresAt = Date.now() + DRAFT_TTL_MS;

      await interaction.update({
        content: '✅ تم إدراج `@everyone`. ارجع للمسودة للمعاينة أو الإرسال.',
        components: []
      }).catch(() => {});
      return;
    }

    // إدراج @here
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.MENTION_HERE}:`)) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);
      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      applyMentionToDraft(draft, '@here');
      draft.expiresAt = Date.now() + DRAFT_TTL_MS;

      await interaction.update({
        content: '✅ تم إدراج `@here`. ارجع للمسودة للمعاينة أو الإرسال.',
        components: []
      }).catch(() => {});
      return;
    }

    // استلام النص الجديد وفتح صفحة الرومات الأولى
    if (interaction.isModalSubmit() && interaction.customId.startsWith('titanium_say_modal:')) {
      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا النظام للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة، اضغط **كتابة رسالة** من اللوحة.', ephemeral: true }).catch(() => {});
      }

      const text = interaction.fields.getTextInputValue('titanium_say_text').trim();
      if (!text) {
        return interaction.reply({ content: '❌ لا يمكن إرسال رسالة فارغة.', ephemeral: true }).catch(() => {});
      }

      draft.content = text;
      draft.page = 0;
      draft.searchQuery = '';
      draft.expiresAt = Date.now() + DRAFT_TTL_MS;

      const built = buildDraftComponents(draftKey, draft, interaction.guild);
      await interaction.reply({
        content: buildDraftMessageContent(draft, built.totalPages, built.page),
        components: built.components,
        ephemeral: true
      }).catch(() => {});
      return;
    }

    // حفظ التعديل وتحديث رسالة المسودة نفسها (بنفس الروم والصفحة المختارة)
    if (interaction.isModalSubmit() && interaction.customId.startsWith('titanium_say_edit_modal:')) {
      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا النظام للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      const text = interaction.fields.getTextInputValue('titanium_say_text').trim();
      if (!text) {
        return interaction.reply({ content: '❌ لا يمكن حفظ رسالة فارغة.', ephemeral: true }).catch(() => {});
      }

      draft.content = text;
      draft.expiresAt = Date.now() + DRAFT_TTL_MS;

      const built = buildDraftComponents(draftKey, draft, interaction.guild);
      await interaction.update({
        content: buildDraftMessageContent(draft, built.totalPages, built.page),
        components: built.components
      }).catch(() => {});
      return;
    }

    // فتح نافذة البحث السريع داخل الصفحات
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.SEARCH_BTN}:`)) {
      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا النظام للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      const modal = new ModalBuilder()
        .setCustomId(`titanium_say_search_modal:${draftKey}`)
        .setTitle('بحث في رومات السيرفر');

      const input = new TextInputBuilder()
        .setCustomId('titanium_say_search_query')
        .setLabel('اسم الروم أو جزء منه (اتركه فارغاً للكل)')
        .setStyle(TextInputStyle.Short)
        .setValue(draft.searchQuery || '')
        .setRequired(false)
        .setMaxLength(100);

      modal.addComponents(new ActionRowBuilder().addComponents(input));
      await interaction.showModal(modal).catch(() => {});
      return;
    }

    // تطبيق البحث والعودة للصفحة 1
    if (interaction.isModalSubmit() && interaction.customId.startsWith('titanium_say_search_modal:')) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      draft.searchQuery = interaction.fields.getTextInputValue('titanium_say_search_query').trim();
      draft.page = 0;
      draft.expiresAt = Date.now() + DRAFT_TTL_MS;

      const built = buildDraftComponents(draftKey, draft, interaction.guild);
      await interaction.update({
        content: buildDraftMessageContent(draft, built.totalPages, built.page),
        components: built.components
      }).catch(() => {});
      return;
    }

    // اختيار الروم من الصفحة الحالية
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.PAGE_SELECT}:`)) {
      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا النظام للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      draft.channelId = interaction.values[0];
      draft.expiresAt = Date.now() + DRAFT_TTL_MS;

      const built = buildDraftComponents(draftKey, draft, interaction.guild);
      await interaction.update({
        content: buildDraftMessageContent(draft, built.totalPages, built.page),
        components: built.components
      }).catch(() => {});
      return;
    }

    // الصفحة السابقة
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.PREV_PAGE}:`)) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      draft.page = Math.max(0, (draft.page || 0) - 1);
      const built = buildDraftComponents(draftKey, draft, interaction.guild);
      await interaction.update({
        content: buildDraftMessageContent(draft, built.totalPages, built.page),
        components: built.components
      }).catch(() => {});
      return;
    }

    // الصفحة التالية
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.NEXT_PAGE}:`)) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      draft.page = (draft.page || 0) + 1;
      const built = buildDraftComponents(draftKey, draft, interaction.guild);
      await interaction.update({
        content: buildDraftMessageContent(draft, built.totalPages, built.page),
        components: built.components
      }).catch(() => {});
      return;
    }

    // إرسال الرسالة مع دعم المنشن
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.SEND_BTN}:`)) {
      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا النظام للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة.', ephemeral: true }).catch(() => {});
      }

      if (!draft.content || !draft.channelId) {
        return interaction.reply({ content: '❌ تأكد من كتابة الرسالة واختيار الروم أولاً.', ephemeral: true }).catch(() => {});
      }

      const targetChannel = await interaction.guild.channels.fetch(draft.channelId).catch(() => null);
      if (!targetChannel || !targetChannel.isTextBased()) {
        return interaction.reply({ content: '❌ تعذر الوصول للروم المختار.', ephemeral: true }).catch(() => {});
      }

      const hasEveryone = /@(everyone|here)/.test(draft.content);
      const me = interaction.guild.members.me;
      const hasBotMentionPerm = Boolean(
        me && targetChannel.permissionsFor?.(me)?.has(PermissionsBitField.Flags.MentionEveryone)
      );

      const allowedMentions = {
        parse: hasBotMentionPerm ? ['users', 'roles', 'everyone'] : ['users', 'roles']
      };

      await targetChannel.send({
        content: draft.content,
        allowedMentions
      });

      PENDING_DRAFTS.delete(draftKey);

      await interaction.update({
        content: `✅ تم إرسال الرسالة إلى <#${targetChannel.id}>.`,
        components: []
      }).catch(() => {});

      if (hasEveryone && !hasBotMentionPerm) {
        await interaction.followUp({
          content: '⚠️ تم إرسال النص، لكن البوت لا يملك صلاحية **Mention Everyone** في هذا الروم فما رنّ `@everyone` / `@here`.',
          ephemeral: true
        }).catch(() => {});
      }
      return;
    }

    // إلغاء المسودة
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.CANCEL_BTN}:`)) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (draft && draft.authorId !== interaction.user.id) {
        return interaction.reply({ content: '❌ هذه المسودة ليست لك.', ephemeral: true }).catch(() => {});
      }

      PENDING_DRAFTS.delete(draftKey);
      await interaction.update({ content: '🗑️ تم إلغاء المسودة.', components: [] }).catch(() => {});
    }
  });
}

module.exports = { initSaySystem };
