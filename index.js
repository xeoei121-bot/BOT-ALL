try {
  require('dotenv').config();
} catch (_) {
  // على Railway نعتمد على Variables مباشرة إذا dotenv غير مثبتة
}

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  MessageFlags,
  Partials,
  PermissionsBitField,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder
} = require('discord.js');
const fs = require('fs-extra');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildMembers
  ],
  partials: [Partials.Channel, Partials.Message, Partials.Reaction]
});

// ====== القيم ======
const TOKEN = process.env.TOKEN;
const TARGET_CHANNEL_ID = "1495466678136606942"; // روم الترشيحات
const LOG_CHANNEL_ID = "1586743392501760040"; // روم اللوحة / الإحصاء
const STARS_LOG_CHANNEL_ID = "1569806154098409512"; // لوق نجوم التقسيمة
const CONGRATS_CHANNEL_ID = "1495466678136606942"; // روم المباركات (أضف الآيدي هنا)

// الرتب (الكباتن)
const CAPTAIN_ROLE_ID = "1487063117375602819";
const BEST_CAPTAIN_ROLE_ID = "1487063698303352923";
const BELT_ROLE_ID = "1496134224795799592";
const GREATEST_CAPTAIN_ROLE_ID = "1498335510358266006";

// رول نجم التقسيمة الثابت
const DIVISION_STAR_ROLE_ID = ""; // أضف آيدي رول نجم التقسيمة هنا

// رولات "ذا بيست" بالترتيب من 1 إلى 15 (أضف الآيديات هنا)
const BEST_ROLE_IDS = [
  "1558803030626017341", // ذا بيست 1
  "1558806055398674472", // ذا بيست 2
  "1558806240740638831", // ذا بيست 3
  "1558806364590051449", // ذا بيست 4
  "1558806505455878254", // ذا بيست 5
  "1558806564201172992", // ذا بيست 6
  "1558806637572132976", // ذا بيست 7
  "1558806761065156719", // ذا بيست 8
  "1558806831374278747", // ذا بيست 9
  "1558807019010662520", // ذا بيست 10
  "1558807281473294337", // ذا بيست 11
  "1558807364046553108", // ذا بيست 12
  "1558807478945185903", // ذا بيست 13
  "1558807553612185660", // ذا بيست 14
  "1558807615654465627"  // ذا بيست 15
];

// روابط الإيمبد
const SERVER_LOGO_URL = "https://www.image2url.com/r2/default/gifs/1798380704572-f2d28be5-f54f-4f65-af8d-f0d3ea997132.gif"; // شعار السيرفر (فوق يمين - setThumbnail)
const CONGRATS_BANNER_URL = "https://www.image2url.com/r2/default/gifs/1798380640682-03d3ffa1-7909-44b3-8f0b-46af2a1d116e.gif"; // الصورة الكبيرة (تحت - setImage)

// لون الإيمبد (مطابق للشعار - عدّل الكود حسب لون الشعار)
const EMBED_COLOR_HEX = "#1b3b32";

// رتبة التحكم بالنجوم
const STAR_MANAGER_ROLE_ID = "1490133596709584976"; // نفس رتبة الإحصاء أيضًا

// لسهولة إدارة صلاحيات الإضافة والحذف
const STAR_MANAGERS = [
  STAR_MANAGER_ROLE_ID // رتبة الإحصاء
];

// ===========================

// تعيين الحد الأقصى لكل رتبة عند الترشيح
const ROLE_MAX = {
  [CAPTAIN_ROLE_ID]: 2,
  [BEST_CAPTAIN_ROLE_ID]: 2,
  [BELT_ROLE_ID]: 3,
  [GREATEST_CAPTAIN_ROLE_ID]: 4
};

const DATA_FILE = "./data.json";
const PANEL_TTL_MS = 30 * 60 * 1000;
const pendingNominations = new Map();

const RECENT_CONGRATS_HISTORY_SIZE = 5; // عدّلها لـ 3 أو 6 حسب راحتك
const recentCongratsIndices = [];

const CONGRATS_MESSAGES = [
  (mention) => `${mention} يحسم نجم التقسيمة بعد أداء استثنائي وحضور طاغٍ فرض فيه كلمته من أول دقيقة حتى صافرة النهاية. صدارة مستحقة في تقسيمات تيتانيوم. 🔥🏆`,
  (mention) => `ها هُوَ ${mention} يكتبُ اسمه بحروفٍ من ذهب، بعد تألقٍ لافت وحضورٍ طاغٍ، صنعَ الفارقَ وأثبتَ للجميع أن النجومية لا تُمنح بل تُنتزع، فاستحقَّ اللقبَ بكل جدارةٍ واستحقاق. انضم إلى تقسيمات تيتانيوم وتوّج نفسك باللقب وأثبت للجميع أنك من الأفضل. 🔥🏆`,
  (mention) => `${mention} يعتلي القمة ويحسم نجم التقسيمة عن جدارة، ثبات في المستوى، قراءة ذكية للّعب، وتأثير مباشر حسم الجولة لصالحه. ⭐🔥`,
  (mention) => `بلمساته وحسمه في اللحظات الصعبة، ${mention} ينتزع لقب نجم التقسيمة ويؤكد أن الكبار يظهرون عندما يشتد التنافس. 🏆⚡`,
  (mention) => `${mention} يقدّم درساً في الحضور والانضباط ويظفر بنجم التقسيمة، أداء لا يترك مجالاً للشك بأن اللقب في مكانه الصحيح. 🔥👑`,
  (mention) => `تتويج مستحق لـ ${mention}؛ سيطرة كاملة على مجريات التقسيمة وترجمة واضحة لكل فرصة أمام المرمى. 🎯🏆`,
  (mention) => `${mention} يخطف الأضواء منذ البداية وينهي الجولة متوّجاً بنجم التقسيمة، حضور يصعب مجاراته. ✨🔥`,
  (mention) => `ليلة كبيرة بطلها ${mention}؛ تحرك ذكي، ضغط متواصل، وحسم لا يعرف التردد في تقسيمات تيتانيوم. ⚡👑`,
  (mention) => `${mention} يثبت مرة أخرى أن الجودة تصنع الفارق، لقب نجم التقسيمة يذهب إلى من استحقّه فعلاً. 🌟🏅`,
  (mention) => `بأسلوبه الخاص، ${mention} يفرض إيقاعه على الجميع ويحصد نجم التقسيمة عن استحقاق كامل. 🔥🛡️`,
  (mention) => `إعلان رسمي: ${mention} نجم التقسيمة بعد مستويات لافتة وتفوّق واضح في أغلب تفاصيل الجولة. 🏆📌`,
  (mention) => `${mention} يجمع بين المهارة والانضباط، ليكتب فصلاً جديداً من التألق ويظفر بنجم التقسيمة. 💎🔥`,
  (mention) => `حين تعلو الأصوات في الملعب، يبقى صوت ${mention} هو الأوضح؛ نجم التقسيمة بلا منازع. 📣🏆`,
  (mention) => `${mention} يقتنص الصدارة ويؤكد أن الاستمرارية هي مفتاح الألقاب في تقسيمات تيتانيوم. ⭐🛡️`,
  (mention) => `أداء متكامل من ${mention} من الدفاع إلى الهجوم، تتويج طبيعي لليلة استثنائية. 🔥⚔️`,
  (mention) => `${mention} يردّ داخل المستطيل بأفضل طريقة ممكنة ويحسم نجم التقسيمة بجدارة. 👑🔥`,
  (mention) => `لمسة حاسمة، تمركز مثالي، وروح قتالية؛ ${mention} يستحق لقب نجم التقسيمة بكل فخر. ⚡🏅`,
  (mention) => `تقسيمة جديدة واسم مألوف في الصدارة: ${mention} يضيف لقب نجم التقسيمة إلى سجله. 🏆✨`,
  (mention) => `${mention} يقلب الموازين ويفرض نفسه كأبرز لاعب في الجولة، مبروك النجومية. 🔥🎯`,
  (mention) => `بهدوء الواثقين، ${mention} يدير الجولة كما يشاء ويغادر بلقب نجم التقسيمة. 🧊🏆`,
  (mention) => `حماس، سرعة، وحضور ذهني؛ ${mention} يتوّج بنجم التقسيمة بعد جولة لا تُنسى. 🚀⭐`,
  (mention) => `${mention} يضع بصمته في كل لقطة مهمة، ليكون الاختيار الأول لنجم التقسيمة. 🎖️🔥`,
  (mention) => `من يبحث عن معيار التميز في تيتانيوم فليُشاهد ما قدّمه ${mention}؛ نجم التقسيمة مستحق. 👑⚡`,
  (mention) => `${mention} يرفع سقف التنافس عالياً ويحصد نجم التقسيمة بعد جهد واضح في كل دقائق اللعب. 🔥📈`,
  (mention) => `شهادة تقدير مستحقة لـ ${mention} بعد قيادة مميزة وحسم أراح فريقه وأربك الخصوم. 🏆🛡️`,
  (mention) => `${mention} يثبت أن الموهبة بلا عمل لا تكفي، فجمع الاثنين وحسم نجم التقسيمة. ⭐💎`,
  (mention) => `جولة اشتعلت مبكراً وأغلقها ${mention} لصالحه؛ لقب نجم التقسيمة يليق بحضوره. 🔥🏆`,
  (mention) => `${mention} يقدّم نسخة استثنائية ويؤكد أنه جاهز لأي تحدٍ قادم في تقسيمات تيتانيوم. ⚡👑`,
  (mention) => `تألق واضح وتأثير لا يُخطئه أحد؛ ${mention} هو نجم التقسيمة لهذه الجولة. 🌟🏆`,
  (mention) => `بروح الأبطال، ${mention} يظفر بنجم التقسيمة ويبعث رسالة واضحة لبقية المنافسين. ⚔️🔥`
];

const BOT_COMMANDS = new Set([
  "!start",
  "!end",
  "!addstar",
  "!removestar",
  "!testcongrats",
  "!done",
  "!wins",
  "!ترتيب",
  "!addwin",
  "!removewin",
  "!delwin",
  "!topwins",
  "!resetwins",
  "!board",
  "!top",
  "!all",
  "!total",
  "!res",
  "!move",
  "!clubs",
  "!setupclub",
  "!club",
  "!testboost",
  "!saypanel",
  "!say"
]);

function isSnowflake(id) {
  return typeof id === "string" && /^\d{17,20}$/.test(id.trim());
}

function isValidHttpUrl(url) {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function resolveEmbedColor(fallback = 0x1b3b32) {
  if (typeof EMBED_COLOR_HEX !== "string") return fallback;
  const cleaned = EMBED_COLOR_HEX.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  return parseInt(cleaned, 16);
}

function isStarManager(member) {
  if (!member) return false;
  if (member.permissions?.has(PermissionsBitField.Flags.Administrator)) return true;
  return member.roles?.cache?.some((r) => STAR_MANAGERS.includes(r.id)) || false;
}

function getNominationMax(member) {
  const memberRoles = member?.roles?.cache?.map((r) => r.id) || [];
  let max = 2; // العضو العادي: 2 كحد أقصى
  for (const r of memberRoles) {
    if (ROLE_MAX[r] && ROLE_MAX[r] > max) {
      max = ROLE_MAX[r];
    }
  }
  return max;
}

function cleanupPendingNominations() {
  const now = Date.now();
  for (const [id, session] of pendingNominations.entries()) {
    if (now > session.expiresAt) {
      pendingNominations.delete(id);
    }
  }
}

function loadData() {
  fs.ensureFileSync(DATA_FILE);
  try {
    const raw = fs.readJsonSync(DATA_FILE);
    return {
      enabled: Boolean(raw.enabled),
      players: raw.players && typeof raw.players === "object" ? raw.players : {},
      leaderboardMessageId: raw.leaderboardMessageId || null
    };
  } catch {
    const fresh = { enabled: false, players: {}, leaderboardMessageId: null };
    fs.writeJsonSync(DATA_FILE, fresh, { spaces: 2 });
    return fresh;
  }
}

function saveData(data) {
  fs.writeJsonSync(DATA_FILE, data, { spaces: 2 });
}

async function sendStatsNotice(text) {
  if (!isSnowflake(LOG_CHANNEL_ID)) return;
  const channel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (channel && channel.isTextBased()) {
    await channel.send(text).catch(() => {});
  }
}

async function sendStarsLog(title, color, fields) {
  try {
    if (!isSnowflake(STARS_LOG_CHANNEL_ID)) return;
    const logChannel = await client.channels.fetch(STARS_LOG_CHANNEL_ID);
    if (!logChannel || !logChannel.isTextBased()) return;

    await logChannel.send({
      embeds: [
        {
          color,
          title,
          fields,
          footer: { text: "Division Stars • Stars Log" },
          timestamp: new Date().toISOString()
        }
      ]
    });
  } catch (err) {
    console.error("[index] Stars log error:", err.message);
  }
}

function getSortedNominees(data) {
  return Object.entries(data.players)
    .sort((a, b) => b[1].stars - a[1].stars)
    .map(([userId, info]) => ({ userId, stars: info.stars || 0 }));
}

function getLeaderboard(data, guild) {
  const sorted = Object.entries(data.players)
    .sort((a, b) => b[1].stars - a[1].stars);

  let text = "🏆 **نجوم التقسيمات:**\n\n";

  if (sorted.length === 0) {
    text += "لا يوجد بيانات بعد.";
  } else {
    sorted.forEach(([id, info], i) => {
      const member = guild.members.cache.get(id);
      const name = member ? `<@${id}>` : `User(${id})`;
      text += `${i + 1}. ${name} — ${info.stars} ⭐\n`;
    });
  }

  return text;
}

async function updateLeaderboard() {
  const data = loadData();
  if (!isSnowflake(LOG_CHANNEL_ID)) return;
  const channel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) return;
  const guild = channel.guild;

  const content = getLeaderboard(data, guild);

  if (!data.leaderboardMessageId) {
    const msg = await channel.send(content);
    data.leaderboardMessageId = msg.id;
    saveData(data);
  } else {
    try {
      const msg = await channel.messages.fetch(data.leaderboardMessageId);
      await msg.edit(content);
    } catch {
      const msg = await channel.send(content);
      data.leaderboardMessageId = msg.id;
      saveData(data);
    }
  }
}

function buildNominationPanelEmbed(session) {
  const topPreview = session.nominees.slice(0, 10).map((n, i) => `${i + 1}. <@${n.userId}> — ${n.stars} ⭐`);
  const selectedLine = session.selectedUserId
    ? `<@${session.selectedUserId}>${session.stagedUserId === session.selectedUserId ? " (مضاف وجاهز للإرسال)" : ""}`
    : "لم يتم اختيار لاعب بعد";

  const embed = new EmbedBuilder()
    .setColor(resolveEmbedColor(0x1b3b32))
    .setTitle("⭐ بانل تتويج نجم التقسيمة")
    .setDescription(
      [
        "اختر **عضواً واحداً فقط** من قائمة المرشحين أو عبر البحث، ثم اضغط **إضافة** وبعدها **إرسال**.",
        "",
        `**اللاعب المختار:** ${selectedLine}`,
        topPreview.length ? `\n**أبرز المرشحين:**\n${topPreview.join("\n")}` : "\n*لا توجد ترشيحات مسجلة، يمكنك الاختيار عبر البحث.*"
      ].join("\n")
    )
    .setFooter({ text: "Titanium • مسؤولين الإحصاء فقط" });

  if (isValidHttpUrl(SERVER_LOGO_URL)) {
    embed.setThumbnail(SERVER_LOGO_URL.trim());
  }

  return embed;
}

function buildNominationPanelComponents(sessionId, session, guild) {
  const rows = [];

  if (session.nominees.length > 0) {
    const slice = session.nominees.slice(0, 25);
    const options = slice.map((n, idx) => {
      const member = guild.members.cache.get(n.userId);
      const label = (member?.displayName || member?.user?.username || `لاعب ${idx + 1}`).slice(0, 90);
      return {
        label: `${idx + 1}. ${label}`,
        description: `${n.stars} ⭐`,
        value: n.userId,
        default: session.selectedUserId === n.userId
      };
    });

    const nomineeMenu = new StringSelectMenuBuilder()
      .setCustomId(`nom_list:${sessionId}`)
      .setPlaceholder("اختر مرشحاً من القائمة...")
      .addOptions(options);

    rows.push(new ActionRowBuilder().addComponents(nomineeMenu));
  }

  const userSearchMenu = new UserSelectMenuBuilder()
    .setCustomId(`nom_search:${sessionId}`)
    .setPlaceholder("أو ابحث عن عضو من السيرفر...")
    .setMinValues(1)
    .setMaxValues(1);

  rows.push(new ActionRowBuilder().addComponents(userSearchMenu));

  const addBtn = new ButtonBuilder()
    .setCustomId(`nom_add:${sessionId}`)
    .setLabel("إضافة")
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(!session.selectedUserId);

  const sendBtn = new ButtonBuilder()
    .setCustomId(`nom_send:${sessionId}`)
    .setLabel("إرسال")
    .setStyle(ButtonStyle.Success)
    .setDisabled(!session.stagedUserId);

  const cancelBtn = new ButtonBuilder()
    .setCustomId(`nom_cancel:${sessionId}`)
    .setLabel("إلغاء")
    .setStyle(ButtonStyle.Danger);

  rows.push(new ActionRowBuilder().addComponents(addBtn, sendBtn, cancelBtn));
  return rows;
}

async function grantWinnerRoles(guild, userId) {
  const member = await guild.members.fetch(userId).catch(() => null);
  const granted = [];
  const failed = [];

  if (!member) {
    return { granted, failed: ["تعذر العثور على العضو في السيرفر"] };
  }

  // 1) رول نجم التقسيمة الثابت
  if (isSnowflake(DIVISION_STAR_ROLE_ID)) {
    const starRole = guild.roles.cache.get(DIVISION_STAR_ROLE_ID);
    if (starRole) {
      if (!member.roles.cache.has(starRole.id)) {
        const ok = await member.roles.add(starRole, "تتويج نجم التقسيمة").then(() => true).catch(() => false);
        if (ok) granted.push(starRole.name);
        else failed.push(starRole.name);
      } else {
        granted.push(`${starRole.name} (موجود مسبقاً)`);
      }
    } else {
      failed.push("رول نجم التقسيمة غير موجود");
    }
  }

  // 2) ترقية رولات "ذا بيست" (1 -> 15) بدون إزالة القديم
  const validBestIds = BEST_ROLE_IDS.filter(isSnowflake);
  if (validBestIds.length > 0) {
    let highestIndex = -1;
    for (let i = 0; i < validBestIds.length; i++) {
      if (member.roles.cache.has(validBestIds[i])) {
        highestIndex = i;
      }
    }

    const nextIndex = highestIndex + 1;
    if (nextIndex < validBestIds.length) {
      const nextRoleId = validBestIds[nextIndex];
      const nextRole = guild.roles.cache.get(nextRoleId);
      if (nextRole) {
        const ok = await member.roles.add(nextRole, `ترقية ذا بيست إلى المستوى ${nextIndex + 1}`).then(() => true).catch(() => false);
        if (ok) granted.push(nextRole.name);
        else failed.push(nextRole.name);
      } else {
        failed.push(`ذا بيست ${nextIndex + 1} غير موجود`);
      }
    }
  }

  return { granted, failed };
}

function pickCongratsTemplate() {
  const availableIndices = CONGRATS_MESSAGES
    .map((_, idx) => idx)
    .filter((idx) => !recentCongratsIndices.includes(idx));

  const pool = availableIndices.length > 0
    ? availableIndices
    : CONGRATS_MESSAGES.map((_, idx) => idx);

  const nextIndex = pool[Math.floor(Math.random() * pool.length)];

  recentCongratsIndices.push(nextIndex);
  if (recentCongratsIndices.length > RECENT_CONGRATS_HISTORY_SIZE) {
    recentCongratsIndices.shift();
  }

  return CONGRATS_MESSAGES[nextIndex];
}

async function sendCongratsAnnouncement(guild, userId) {
  if (!isSnowflake(CONGRATS_CHANNEL_ID)) {
    throw new Error("CONGRATS_CHANNEL_ID غير مضبوط");
  }

  const channel = await guild.channels.fetch(CONGRATS_CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    throw new Error("تعذر الوصول إلى روم المباركات");
  }

  const mention = `<@${userId}>`;
  const template = pickCongratsTemplate();

  const embed = new EmbedBuilder()
    .setColor(resolveEmbedColor(0x1b3b32))
    .setTitle("🏆 نجم التقسيمة")
    .setDescription(template(mention))
    .setFooter({ text: "Titanium • تقسيمات تيتانيوم" })
    .setTimestamp();

  if (isValidHttpUrl(SERVER_LOGO_URL)) {
    embed.setThumbnail(SERVER_LOGO_URL.trim());
  }
  if (isValidHttpUrl(CONGRATS_BANNER_URL)) {
    embed.setImage(CONGRATS_BANNER_URL.trim());
  }

  await channel.send({
    content: `@everyone\n\n`,
    embeds: [embed],
    allowedMentions: { parse: ["everyone", "users"] }
  });

  await channel.send({
    content: mention,
    allowedMentions: { users: [userId] }
  });
}

async function sendTestCongratsAnnouncement(guild, userId) {
  if (!isSnowflake(CONGRATS_CHANNEL_ID)) {
    throw new Error("CONGRATS_CHANNEL_ID غير مضبوط");
  }

  const channel = await guild.channels.fetch(CONGRATS_CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    throw new Error("تعذر الوصول إلى روم المباركات");
  }

  const mention = `<@${userId}>`;
  const template = pickCongratsTemplate();

  const embed = new EmbedBuilder()
    .setColor(resolveEmbedColor(0x1b3b32))
    .setTitle("🏆 نجم التقسيمة (اختبار)")
    .setDescription(template(mention))
    .setFooter({ text: "Titanium" })
    .setTimestamp();

  if (isValidHttpUrl(SERVER_LOGO_URL)) {
    embed.setThumbnail(SERVER_LOGO_URL.trim());
  }
  if (isValidHttpUrl(CONGRATS_BANNER_URL)) {
    embed.setImage(CONGRATS_BANNER_URL.trim());
  }

  await channel.send({
    embeds: [embed],
    allowedMentions: { users: [userId] }
  });

  await channel.send({
    content: mention,
    allowedMentions: { users: [userId] }
  });
}

client.on("messageCreate", async (message) => {
  if (message.author.bot || !message.guild) return;

  try {
    const data = loadData();

    if (message.content.startsWith("!")) {
      const args = message.content.trim().split(/\s+/);
      const cmd = args[0].toLowerCase();

      // حذف الرسائل الإدارية غير التابعة لأوامر البوت داخل روم الترشيحات فقط
      if (
        message.channel.id === TARGET_CHANNEL_ID &&
        !BOT_COMMANDS.has(cmd) &&
        message.member?.permissions?.has(PermissionsBitField.Flags.ManageMessages)
      ) {
        message.delete().catch(() => {});
      }

      if (cmd === "!testcongrats") {
        if (!isStarManager(message.member)) return;
        await message.delete().catch(() => {});
        try {
          await sendTestCongratsAnnouncement(message.guild, message.author.id);
          await sendStatsNotice(`🧪 ${message.author} أرسل اختبار مباركة في روم المباركات.`);
        } catch (err) {
          await sendStatsNotice(`❌ فشل اختبار المباركة لـ ${message.author}: ${err?.message || "خطأ غير معروف"}`);
        }
        return;
      }

      if (cmd === "!start") {
        if (!isStarManager(message.member)) {
          await message.delete().catch(() => {});
          await sendStatsNotice(`❌ ${message.author} حاول تشغيل \`!start\` بدون صلاحية.`);
          return;
        }
        data.enabled = true;
        saveData(data);
        await message.delete().catch(() => {});
        await sendStatsNotice(`✅ ${message.author} فعّل ترشيحات نجوم التقسيمة.`);
        await sendStarsLog("▶️ تفعيل الترشيحات", 0x57f287, [
          { name: "المنفّذ", value: `<@${message.author.id}>`, inline: true }
        ]);
        return;
      }

      if (cmd === "!end") {
        if (!isStarManager(message.member)) {
          await message.delete().catch(() => {});
          await sendStatsNotice(`❌ ${message.author} حاول إنهاء الترشيحات بـ \`!end\` بدون صلاحية.`);
          return;
        }
        data.enabled = false;

        const nomineesSnapshot = getSortedNominees(data);

        const channel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
        if (channel && channel.isTextBased()) {
          const finalBoard = getLeaderboard(data, channel.guild);
          await channel.send("🏆 **النتائج النهائية:**\n\n" + finalBoard);
        }

        data.players = {};
        data.leaderboardMessageId = null;
        saveData(data);

        await message.delete().catch(() => {});
        await sendStatsNotice(`⏹️ ${message.author} أنهى وصفّر نجوم التقسيمة.`);
        await sendStarsLog("⏹️ إنهاء وتصفير النجوم", 0xed4245, [
          { name: "المنفّذ", value: `<@${message.author.id}>`, inline: true }
        ]);

        // إرسال بانل اختيار نجم التقسيمة في نفس الروم الذي نُفّذ فيه الأمر
        if (message.channel && message.channel.isTextBased()) {
          cleanupPendingNominations();
          const sessionId = `${message.author.id}_${Date.now()}`;
          const session = {
            guildId: message.guild.id,
            channelId: message.channel.id,
            nominees: nomineesSnapshot,
            selectedUserId: nomineesSnapshot[0]?.userId || null,
            stagedUserId: null,
            expiresAt: Date.now() + PANEL_TTL_MS
          };
          pendingNominations.set(sessionId, session);

          const panelMsg = await message.channel.send({
            embeds: [buildNominationPanelEmbed(session)],
            components: buildNominationPanelComponents(sessionId, session, message.guild)
          }).catch(() => null);

          if (panelMsg) {
            session.messageId = panelMsg.id;
          }
        }
        return;
      }

      // إضافة نقاط يدوي
      if (cmd === "!addstar") {
        if (!isStarManager(message.member)) return;

        const user = message.mentions.users.first();
        const amount = parseInt(args[2], 10) || 1;
        if (!user) return message.reply("❌ منشن العضو: `!addstar @عضو [العدد]`");

        if (!data.players[user.id]) data.players[user.id] = { stars: 0 };
        data.players[user.id].stars += amount;

        saveData(data);
        await updateLeaderboard();

        const logChannel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
        if (logChannel && logChannel.isTextBased()) {
          await logChannel.send(`✅ ${message.author} أعطى ${user} ${amount} ⭐`);
        }

        await message.reply(`✅ تمت إضافة **${amount}** ⭐ لـ ${user}.`).catch(() => {});
        await message.delete().catch(() => {});

        await sendStarsLog("⭐ إضافة نجوم يدوية", 0x57f287, [
          { name: "المنفّذ", value: `<@${message.author.id}>`, inline: true },
          { name: "العضو", value: `<@${user.id}>`, inline: true },
          { name: "العدد", value: `+${amount}`, inline: true },
          { name: "الإجمالي", value: `${data.players[user.id].stars} ⭐`, inline: true }
        ]);
        return;
      }

      // إزالة نقاط يدوي
      if (cmd === "!removestar") {
        if (!isStarManager(message.member)) return;

        const user = message.mentions.users.first();
        const amount = parseInt(args[2], 10) || 1;
        if (!user || !data.players[user.id]) return message.reply("❌ العضو غير موجود في القائمة.");

        data.players[user.id].stars -= amount;
        if (data.players[user.id].stars < 0) data.players[user.id].stars = 0;

        saveData(data);
        await updateLeaderboard();

        const logChannel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
        if (logChannel && logChannel.isTextBased()) {
          await logChannel.send(`⚠️ ${message.author} أزال ${amount} ⭐ من ${user}`);
        }

        await message.reply(`⚠️ تمت إزالة **${amount}** ⭐ من ${user}.`).catch(() => {});
        await message.delete().catch(() => {});

        await sendStarsLog("⚠️ إزالة نجوم يدوية", 0xfee75c, [
          { name: "المنفّذ", value: `<@${message.author.id}>`, inline: true },
          { name: "العضو", value: `<@${user.id}>`, inline: true },
          { name: "العدد", value: `-${amount}`, inline: true },
          { name: "المتبقي", value: `${data.players[user.id].stars} ⭐`, inline: true }
        ]);
        return;
      }
    }

    // ===== الترشيحات من الأعضاء =====
    if (!data.enabled) return;
    if (message.channel.id !== TARGET_CHANNEL_ID) return;

    const mentions = [...message.mentions.users.values()];
    if (mentions.length === 0) return;

    const unique = [...new Set(mentions.map(u => u.id))];
    const max = getNominationMax(message.member);

    if (unique.length > max) {
      return message.reply(`ترشيحك لن يتم اعتماده بسبب ان ماعندك رتبة تسمح لك ترشح اكثر من ${max}`);
    }

    unique.forEach(id => {
      if (id === message.author.id) return; // منع الترشيح لنفسه

      if (!data.players[id]) {
        data.players[id] = { stars: 0 };
      }

      data.players[id].stars += 1;
    });

    saveData(data);
    await updateLeaderboard();
  } catch (err) {
    console.error("[index] messageCreate error:", err.message);
  }
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.guild) return;

  const isNomInteraction =
    interaction.customId?.startsWith("nom_list:") ||
    interaction.customId?.startsWith("nom_search:") ||
    interaction.customId?.startsWith("nom_add:") ||
    interaction.customId?.startsWith("nom_send:") ||
    interaction.customId?.startsWith("nom_cancel:");

  if (!isNomInteraction) return;

  if (!isStarManager(interaction.member)) {
    return interaction.reply({
      content: "❌ هذا البانل مخصص لمسؤولي الإحصاء فقط.",
      flags: MessageFlags.Ephemeral
    }).catch(() => {});
  }

  const [, sessionId] = interaction.customId.split(":");
  const session = pendingNominations.get(sessionId);

  if (!session || Date.now() > session.expiresAt) {
    pendingNominations.delete(sessionId);
    return interaction.reply({
      content: "❌ انتهت صلاحية البانل.",
      flags: MessageFlags.Ephemeral
    }).catch(() => {});
  }

  if (interaction.isStringSelectMenu() && interaction.customId.startsWith("nom_list:")) {
    session.selectedUserId = interaction.values[0] || null;
    return interaction.update({
      embeds: [buildNominationPanelEmbed(session)],
      components: buildNominationPanelComponents(sessionId, session, interaction.guild)
    }).catch(() => {});
  }

  if (interaction.isUserSelectMenu() && interaction.customId.startsWith("nom_search:")) {
    session.selectedUserId = interaction.values[0] || null;
    return interaction.update({
      embeds: [buildNominationPanelEmbed(session)],
      components: buildNominationPanelComponents(sessionId, session, interaction.guild)
    }).catch(() => {});
  }

  if (interaction.isButton() && interaction.customId.startsWith("nom_add:")) {
    if (!session.selectedUserId) {
      return interaction.reply({
        content: "❌ اختر لاعباً أولاً.",
        flags: MessageFlags.Ephemeral
      }).catch(() => {});
    }
    session.stagedUserId = session.selectedUserId;
    return interaction.update({
      embeds: [buildNominationPanelEmbed(session)],
      components: buildNominationPanelComponents(sessionId, session, interaction.guild)
    }).catch(() => {});
  }

  if (interaction.isButton() && interaction.customId.startsWith("nom_cancel:")) {
    pendingNominations.delete(sessionId);
    await interaction.message.delete().catch(() => {});
    return interaction.reply({
      content: "🗑️ تم إلغاء وإغلاق البانل.",
      flags: MessageFlags.Ephemeral
    }).catch(() => {});
  }

  if (interaction.isButton() && interaction.customId.startsWith("nom_send:")) {
    const winnerId = session.stagedUserId || session.selectedUserId;
    if (!winnerId) {
      return interaction.reply({
        content: "❌ اضغط «إضافة» على لاعب واحد قبل الإرسال.",
        flags: MessageFlags.Ephemeral
      }).catch(() => {});
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

    try {
      const roleResult = await grantWinnerRoles(interaction.guild, winnerId);
      await sendCongratsAnnouncement(interaction.guild, winnerId);

      pendingNominations.delete(sessionId);
      await interaction.message.delete().catch(() => {});

      await sendStarsLog("🏆 تتويج نجم التقسيمة", 0xd4af37, [
        { name: "المنفّذ", value: `<@${interaction.user.id}>`, inline: true },
        { name: "الفائز", value: `<@${winnerId}>`, inline: true },
        { name: "الرولات الممنوحة", value: roleResult.granted.length ? roleResult.granted.join("، ") : "لا يوجد", inline: false },
        ...(roleResult.failed.length
          ? [{ name: "تعذر منحها", value: roleResult.failed.join("، "), inline: false }]
          : [])
      ]);

      await interaction.editReply({
        content: [
          `✅ تم إرسال المباركة لـ <@${winnerId}> وإغلاق البانل.`,
          roleResult.granted.length ? `**الرولات:** ${roleResult.granted.join("، ")}` : "",
          roleResult.failed.length ? `⚠️ **تعذر منح:** ${roleResult.failed.join("، ")}` : ""
        ].filter(Boolean).join("\n")
      }).catch(() => {});
    } catch (err) {
      await interaction.editReply({
        content: `❌ فشل الإرسال: ${err?.message || "خطأ غير معروف"}`
      }).catch(() => {});
    }
  }
});

const { initWinsSystem } = require('./winsSystem');
const { initMoveSystem } = require('./moveSystem');
const { initClubsSystem } = require('./clubsSystem');
const { initWelcomeBoostSystem } = require('./welcomeBoostSystem');
const { initSaySystem } = require("./saySystem");
const { initClubSetupSystem } = require('./clubSetupSystem');
initClubSetupSystem(client);
initSaySystem(client);
initWelcomeBoostSystem(client);
initWinsSystem(client);
initMoveSystem(client);
initClubsSystem(client);

client.login(TOKEN);
