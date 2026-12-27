const fs = require("fs-extra");
const path = require("path");
const { EmbedBuilder, PermissionsBitField } = require("discord.js");

const STATS_ROLE_ID = "1490133596709584976";
const CHANNEL_ID = "1359414548184043570"; // روم النتائج
const ANNOUNCE_CHANNEL = "1487129504857067530"; // روم التتويج
const LOG_CHANNEL_ID = "1586743392501760040"; // لوق فرز النتائج

// رولات التتويج للكباتن
const CAPTAIN_ROLE_ID = "1487063117375602819"; // أضف آيدي رول كابتيين الأساسي هنا

// رولات "ذا كبيتانو" بالترتيب من 1 إلى 10
const CAPITANO_ROLE_IDS = [
  "1558810177073979392", // ذا كبيتانو 1
  "1558810759998214185", // ذا كبيتانو 2
  "1558810801912160277", // ذا كبيتانو 3
  "1558811530290659429", // ذا كبيتانو 4
  "1558811587949625434", // ذا كبيتانو 5
  "1558811627778744383", // ذا كبيتانو 6
  "1558811664059473980", // ذا كبيتانو 7
  "1558811704950001734", // ذا كبيتانو 8
  "1558811740089614427", // ذا كبيتانو 9
  "1558811787498102875"  // ذا كبيتانو 10
];

// روابط وصور الإيمبد
const SERVER_LOGO_URL = "https://www.image2url.com/r2/default/gifs/1798380704572-f2d28be5-f54f-4f65-af8d-f0d3ea997132.gif"; // شعار السيرفر (فوق يمين - setThumbnail)
const CONGRATS_BANNER_URL = "https://www.image2url.com/r2/default/gifs/1798411806863-dea7b6b2-f26c-446d-a402-9b397f55fe90.gif"; // الصورة الكبيرة (تحت - setImage)
const ANNOUNCE_EMBED_COLOR = "#347235";

const WINS_FILE = path.join(__dirname, "wins.json");
const TOTAL_WINS_FILE = path.join(__dirname, "totalWins.json");
const DIVISION_FILE = path.join(__dirname, "division.json");
const STATE_FILE = path.join(__dirname, "winsState.json");

let wins = {};
let totalWins = {};
let divisionCount = 0;
let leaderboardMessageId = null;

const RTL = "\u200F";

// 🔥 رسائل اللقب (بدون @everyone داخلها)
const winnerMessages = [
  `بعد منافسة قوية في تقسيمات تيتانيوم، يتمكن من حسم اللقب بعد أداء متكامل وثبات واضح طوال المواجهات.\n\nلم يكن هذا الفوز مجرد نتيجة، بل تأكيد جديد على قدرته في فرض السيطرة والتفوق أمام منافسين أقوياء.\n\nليواصل بذلك ترسيخ اسمه بين نخبة الكباتن في هذه المنافسة.`,
  `في أجواء مليئة بالتحدي، ينجح في الحفاظ على اللقب بعد سلسلة مباريات قوية ومليئة بالندية.\n\nقدم مستوى ثابت يعكس خبرته العالية وتحكمه الكامل في مجريات اللعب.\n\nليثبت أنه من الأسماء التي لا تتأثر بالضغط وتبقى دائمًا في القمة.`,
  `يعود من جديد ليحسم اللقب بعد أداء احترافي وثقة واضحة في جميع الجولات.\n\nتعامل مع كل مواجهة بتركيز عالٍ ونجح في فرض أسلوبه الخاص.\n\nليؤكد أنه لاعب يصنع الفارق ويستحق هذا التتويج.`,
  `بعد منافسة شرسة، يتمكن من خطف اللقب ويواصل كتابة اسمه في القمة.\n\nلم يمنح خصومه أي فرصة حقيقية للعودة وفرض سيطرته منذ البداية.\n\nليثبت أنه أحد أعمدة المنافسة في تقسيمات تيتانيوم.`,
  `يحقق اللقب بعد سلسلة مواجهات قوية أظهر خلالها مستوى عالي من الاحترافية.\n\nنجح في التعامل مع الضغط وتحويله إلى تفوق داخل الملعب.\n\nليؤكد أنه من أخطر الكباتن في هذه البطولة.`,
  `يحسم اللقب بعد أداء متوازن وثبات ملحوظ في جميع الجولات.\n\nقدم مباريات قوية تعكس خبرته الكبيرة وقدرته على إدارة المواجهات.\n\nليثبت أنه من الصفوة ويستحق القمة بجدارة.`,
  `يتوج من جديد بعد أداء قوي وسيطرة واضحة على مجريات اللعب.\n\nنجح في التفوق على منافسين أقوياء بثقة عالية.\n\nليؤكد استمراريته في القمة دون أي تراجع.`,
  `يخطف اللقب بعد سلسلة مباريات ناجحة وأداء ثابت من البداية للنهاية.\n\nتعامل مع جميع التحديات بذكاء وهدوء.\n\nليثبت أنه لاعب لا يكتفي بالفوز بل يصنع الهيمنة.`,
  `يفرض نفسه في الصدارة ويحسم اللقب بعد أداء متكامل في جميع المواجهات.\n\nأظهر مستوى عالي من التركيز والانضباط.\n\nليؤكد أنه من أبرز الأسماء في هذه الساحة.`,
  `يعود بقوة ويحسم اللقب بعد منافسة قوية وأداء ثابت.\n\nنجح في السيطرة على اللحظات الحاسمة بكل ثقة.\n\nليثبت أنه لاعب يعتمد عليه في أصعب الظروف.`,
  `يحقق اللقب بعد أداء احترافي وثبات واضح في جميع الجولات.\n\nلم يتراجع أمام أي تحدي وواصل بنفس المستوى حتى النهاية.\n\nليؤكد أنه من نخبة اللاعبين في هذه المنافسة.`,
  `يحافظ على اللقب بعد سلسلة مواجهات قوية وأداء مميز.\n\nفرض أسلوبه على جميع المنافسين دون استثناء.\n\nليثبت أنه أحد أقوى الأسماء في تقسيمات تيتانيوم.`,
  `يتصدر من جديد ويحسم اللقب بعد أداء قوي وتحكم كامل في المباريات.\n\nنجح في قراءة اللعب والتفوق في جميع المواجهات.\n\nليؤكد أنه لاعب من الطراز الرفيع.`,
  `يخطف اللقب بعد أداء متكامل وثقة عالية في جميع الجولات.\n\nأثبت أنه قادر على التعامل مع أقوى المنافسين.\n\nليواصل ترسيخ اسمه في القمة.`,
  `يتوج باللقب بعد منافسة قوية وأداء ثابت طوال التقسيمات.\n\nنجح في فرض سيطرته منذ البداية وحتى النهاية.\n\nليؤكد أنه يستحق هذا الإنجاز بكل جدارة.`,
  `يواصل تألقه ويحسم اللقب بعد أداء قوي وثبات واضح في جميع المواجهات.\n\nنجح في فرض أسلوبه الخاص والتفوق على منافسين أقوياء دون تراجع.\n\nليؤكد أنه أحد أبرز الكباتن في هذه المنافسة.`,
  `يخطف اللقب بعد سلسلة مباريات حاسمة أظهر خلالها مستوى عالي من التركيز.\n\nتعامل مع جميع المواجهات بثقة وثبات حتى النهاية.\n\nليثبت أنه لاعب يصعب مجاراته في هذه التقسيمات.`,
  `يحسم اللقب بعد أداء متكامل وتحكم واضح في مجريات اللعب.\n\nفرض سيطرته على جميع الجولات وقدم مستوى ثابت.\n\nليؤكد استحقاقه الكامل لهذا التتويج.`,
  `يتوج من جديد بعد منافسة قوية وأداء احترافي طوال التقسيمات.\n\nنجح في التعامل مع الضغط والتفوق في اللحظات الحاسمة.\n\nليثبت أنه من نخبة اللاعبين في الساحة.`,
  `يواصل فرض اسمه في القمة بعد حسم اللقب بأداء ثابت ومميز.\n\nقدم مباريات قوية تعكس خبرته الكبيرة في المنافسة.\n\nليؤكد أنه أحد الأسماء التي لا تغيب عن الصدارة.`,
  `يحقق اللقب بعد سلسلة نتائج إيجابية وأداء متوازن في جميع الجولات.\n\nنجح في الحفاظ على مستواه رغم قوة المنافسة.\n\nليثبت أنه يستحق هذا الإنجاز بكل جدارة.`,
  `يحسم الكابيتانو بعد مواجهة قوية وأداء منظم طوال التقسيمات.\n\nأظهر قدرة عالية على التحكم في إيقاع اللعب.\n\nليؤكد أنه لاعب يعتمد عليه في أصعب اللحظات.`,
  `يخطف اللقب بعد أداء قوي وثقة واضحة في جميع المواجهات.\n\nنجح في فرض أسلوبه والتفوق على الجميع.\n\nليثبت أنه من الصفوة في هذه المنافسة.`,
  `يتصدر الترتيب ويحسم اللقب بعد سلسلة مواجهات ناجحة.\n\nقدم مستوى ثابت يعكس احترافيته العالية.\n\nليؤكد أنه أحد أبرز الكباتن في هذه البطولة.`,
  `يتوج باللقب بعد أداء مميز وثبات في جميع الجولات.\n\nتعامل مع جميع التحديات بثقة كبيرة.\n\nليثبت أنه لاعب يصنع الفارق في كل مرة.`
];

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

function loadJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return fs.readJsonSync(filePath);
    }
  } catch (err) {
    console.error(`[winsSystem] Failed reading ${filePath}:`, err.message);
  }
  return fallback;
}

function saveAllFiles() {
  fs.writeJsonSync(WINS_FILE, wins, { spaces: 2 });
  fs.writeJsonSync(TOTAL_WINS_FILE, totalWins, { spaces: 2 });
  fs.writeJsonSync(DIVISION_FILE, divisionCount, { spaces: 2 });
  fs.writeJsonSync(STATE_FILE, { leaderboardMessageId }, { spaces: 2 });
}

function loadAllFiles() {
  wins = loadJsonSafe(WINS_FILE, {});
  totalWins = loadJsonSafe(TOTAL_WINS_FILE, {});
  const rawDivision = loadJsonSafe(DIVISION_FILE, 0);
  divisionCount = typeof rawDivision === "number" ? rawDivision : 0;
  const state = loadJsonSafe(STATE_FILE, {});
  leaderboardMessageId = state.leaderboardMessageId || null;
}

async function grantChampionRoles(guild, userId) {
  const member = await guild.members.fetch(userId).catch(() => null);
  const granted = [];
  const failed = [];

  if (!member) {
    return { granted, failed: ["تعذر العثور على العضو في السيرفر"] };
  }

  const botMember = guild.members.me;
  if (!botMember?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) {
    return { granted, failed: ["البوت لا يملك صلاحية ManageRoles"] };
  }

  // 1) رول كابتيين الأساسي
  if (isSnowflake(CAPTAIN_ROLE_ID)) {
    const captainRole = guild.roles.cache.get(CAPTAIN_ROLE_ID.trim());
    if (!captainRole) {
      failed.push("رول كابتيين غير موجود");
    } else if (botMember.roles.highest.position <= captainRole.position) {
      failed.push(`${captainRole.name} (أعلى من أو يساوي رتبة البوت)`);
    } else if (member.roles.cache.has(captainRole.id)) {
      granted.push(`${captainRole.name} (موجود مسبقاً)`);
    } else {
      const ok = await member.roles
        .add(captainRole, "تتويج كابتن التقسيمات")
        .then(() => true)
        .catch(() => false);
      if (ok) granted.push(captainRole.name);
      else failed.push(captainRole.name);
    }
  }

  // 2) ترقية رولات "ذا كبيتانو" (1 -> 10) بدون إزالة القديم
  const validCapitainoIds = CAPITANO_ROLE_IDS.filter(isSnowflake).map((id) => id.trim());
  if (validCapitainoIds.length > 0) {
    let highestIndex = -1;
    for (let i = 0; i < validCapitainoIds.length; i++) {
      if (member.roles.cache.has(validCapitainoIds[i])) {
        highestIndex = i;
      }
    }

    const nextIndex = highestIndex + 1;
    if (nextIndex < validCapitainoIds.length) {
      const nextRoleId = validCapitainoIds[nextIndex];
      const nextRole = guild.roles.cache.get(nextRoleId);
      if (!nextRole) {
        failed.push(`ذا كبيتانو ${nextIndex + 1} غير موجود`);
      } else if (botMember.roles.highest.position <= nextRole.position) {
        failed.push(`${nextRole.name} (أعلى من أو يساوي رتبة البوت)`);
      } else {
        const ok = await member.roles
          .add(nextRole, `ترقية ذا كبيتانو إلى المستوى ${nextIndex + 1}`)
          .then(() => true)
          .catch(() => false);
        if (ok) granted.push(nextRole.name);
        else failed.push(nextRole.name);
      }
    } else {
      granted.push(`وصل للحد الأقصى (ذا كبيتانو ${validCapitainoIds.length})`);
    }
  }

  return { granted, failed };
}

function buildWinnerEmbed({ userId, bodyText, winsCount }) {
  const mention = `<@${userId}>`;
  const embed = new EmbedBuilder()
    .setColor(ANNOUNCE_EMBED_COLOR)
    .setTitle(`${RTL}🏆 TITANIUM`)
    .setDescription(
      [
        `${RTL}👑 ${mention}`,
        "",
        `${RTL}${bodyText}`,
        "",
        `${RTL}🔥 عدد الفوز: ${winsCount}`
      ].join("\n")
    )
    .setFooter({ text: "TITANIUM CAPTAIN" })
    .setTimestamp();

  if (isValidHttpUrl(SERVER_LOGO_URL)) {
    embed.setThumbnail(SERVER_LOGO_URL.trim());
  }
  if (isValidHttpUrl(CONGRATS_BANNER_URL)) {
    embed.setImage(CONGRATS_BANNER_URL.trim());
  }

  return embed;
}

async function sendResultsLog(client, { title, color, fields, description }) {
  try {
    const logChannel = await client.channels.fetch(LOG_CHANNEL_ID);
    if (!logChannel || !logChannel.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setColor(color || 0x2b2d31)
      .setTitle(title)
      .setFooter({ text: "39F" })
      .setTimestamp();

    if (description) embed.setDescription(description);
    if (fields?.length) embed.addFields(fields);

    await logChannel.send({ embeds: [embed] });
  } catch (err) {
    console.error("[winsSystem] Log error:", err.message);
  }
}

// 🏆 لوحة الشرف
async function updateLeaderboard(channel) {
  const sorted = Object.entries(wins).sort((a, b) => b[1] - a[1]);

  const text = sorted.length
    ? sorted
        .map(
          (p, i) =>
            `${i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}-`} <@${p[0]}> — ${p[1]} فوز`
        )
        .join("\n")
    : "لا يوجد بيانات";

  const embed = new EmbedBuilder()
    .setColor("#2b2d31")
    .setTitle("🏆 لوحة الشرف")
    .setDescription(text.slice(0, 4000));

  try {
    if (!leaderboardMessageId) {
      const msg = await channel.send({ embeds: [embed] });
      leaderboardMessageId = msg.id;
      saveAllFiles();
    } else {
      const msg = await channel.messages.fetch(leaderboardMessageId).catch(() => null);
      if (msg) {
        await msg.edit({ embeds: [embed] });
      } else {
        const msgNew = await channel.send({ embeds: [embed] });
        leaderboardMessageId = msgNew.id;
        saveAllFiles();
      }
    }
  } catch (err) {
    console.error("[winsSystem] Leaderboard error:", err.message);
  }
}

function initWinsSystem(client) {
  loadAllFiles();

  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.guild) return;

    try {
      const content = msg.content.trim();
      const hasStatsRole = msg.member?.roles?.cache?.has(STATS_ROLE_ID);
      const canStats = hasStatsRole || msg.member?.permissions?.has("Administrator");

      // 🔥 تصفير كامل
      if (content === "!res") {
        if (!canStats) {
          return msg.reply("❌ هذا الأمر للإدارة فقط");
        }

        wins = {};
        totalWins = {};
        divisionCount = 0;
        leaderboardMessageId = null;
        saveAllFiles();

        await sendResultsLog(client, {
          title: "♻️ لوق تصفير كامل للنتائج",
          color: 0xed4245,
          fields: [
            { name: "المنفّذ", value: `<@${msg.author.id}>`, inline: true },
            { name: "الروم", value: `<#${msg.channel.id}>`, inline: true }
          ]
        });

        return msg.reply("♻️ تم تصفير جميع الإحصائيات");
      }

      // 👇 باقي الأوامر فقط بروم النتائج
      if (msg.channel.id !== CHANNEL_ID) return;

      // 📊 لوحة الشرف
      if (content === "!board" || content === "!top") {
        if (!canStats) return;
        leaderboardMessageId = null;
        await updateLeaderboard(msg.channel);
        return msg.reply("📊 تم عرض لوحة الشرف");
      }

      // 📈 إحصائيات الأسبوع
      if (content === "!all") {
        if (!canStats) return;
        const sorted = Object.entries(wins).sort((a, b) => b[1] - a[1]);
        if (!sorted.length) return msg.reply("❌ لا يوجد بيانات");

        const text = sorted.map((p, i) => `${i + 1}- <@${p[0]}> : ${p[1]} فوز`).join("\n");

        return msg.channel.send({
          embeds: [
            new EmbedBuilder()
              .setColor("#5865f2")
              .setTitle("📊 إحصائيات الأسبوع")
              .setDescription(text.slice(0, 4000))
          ]
        });
      }

      // 🏆 إحصائيات دائمة
      if (content === "!total") {
        if (!canStats) return;
        const sorted = Object.entries(totalWins).sort((a, b) => b[1] - a[1]);
        if (!sorted.length) return msg.reply("❌ لا يوجد بيانات");

        const text = sorted.map((p, i) => `${i + 1}- <@${p[0]}> : ${p[1]} فوز`).join("\n");

        return msg.channel.send({
          embeds: [
            new EmbedBuilder()
              .setColor("#00ff99")
              .setTitle("🏆 الإحصائيات الكاملة")
              .setDescription(text.slice(0, 4000))
          ]
        });
      }

      // ➕ إضافة فوز
      if (content.startsWith("!addwin")) {
        if (!canStats) return;
        const user = msg.mentions.users.first();
        const amount = parseInt(content.split(/\s+/)[2], 10) || 1;

        if (!user) return msg.channel.send("حدد شخص");

        wins[user.id] = (wins[user.id] || 0) + amount;
        totalWins[user.id] = (totalWins[user.id] || 0) + amount;
        saveAllFiles();

        await sendResultsLog(client, {
          title: "➕ لوق إضافة فوز يدوي",
          color: 0x57f287,
          fields: [
            { name: "المنفّذ", value: `<@${msg.author.id}>`, inline: true },
            { name: "العضو", value: `<@${user.id}>`, inline: true },
            { name: "العدد المضاف", value: `+${amount}`, inline: true },
            { name: "رصيد الأسبوع", value: `${wins[user.id]}`, inline: true },
            { name: "الرصيد الكلي", value: `${totalWins[user.id]}`, inline: true }
          ]
        });

        return msg.channel.send(`✅ تم إضافة ${amount} فوز لـ ${user}`);
      }

      // ➖ إزالة فوز
      if (content.startsWith("!removewin")) {
        if (!canStats) return;
        const user = msg.mentions.users.first();
        const amount = parseInt(content.split(/\s+/)[2], 10) || 1;

        if (!user) return msg.channel.send("حدد شخص");
        if (!wins[user.id]) return msg.channel.send("ما عنده فوز");

        wins[user.id] -= amount;
        if (wins[user.id] <= 0) delete wins[user.id];
        saveAllFiles();

        await sendResultsLog(client, {
          title: "➖ لوق حذف فوز يدوي",
          color: 0xfee75c,
          fields: [
            { name: "المنفّذ", value: `<@${msg.author.id}>`, inline: true },
            { name: "العضو", value: `<@${user.id}>`, inline: true },
            { name: "العدد المحذوف", value: `-${amount}`, inline: true },
            { name: "رصيد الأسبوع المتبقي", value: `${wins[user.id] || 0}`, inline: true }
          ]
        });

        return msg.channel.send(`❌ تم إزالة ${amount} فوز من ${user}`);
      }

      // 🎯 done
      if (content.toLowerCase().startsWith("!done")) {
        if (!canStats) {
          return msg.reply("❌ هذا الأمر لرتبة الإحصاء فقط.");
        }

        const number = parseInt(content.split(/\s+/)[1], 10);

        if (!Number.isNaN(number)) divisionCount = Math.max(0, Math.min(number, 10));
        else divisionCount = Math.min(divisionCount + 1, 10);

        saveAllFiles();

        await msg.channel.send(`📊 تم تسجيل تقسيمة (${divisionCount}/10)`);
        await msg.delete().catch(() => null);

        await sendResultsLog(client, {
          title: "📊 لوق تسجيل تقسيمة",
          color: 0x5865f2,
          fields: [
            { name: "المنفّذ", value: `<@${msg.author.id}>`, inline: true },
            { name: "الروم", value: `<#${msg.channel.id}>`, inline: true },
            { name: "التقسيمة", value: `${divisionCount}/10`, inline: true }
          ]
        });

        if (divisionCount >= 10) {
          const sorted = Object.entries(wins).sort((a, b) => b[1] - a[1]);
          if (!sorted.length) {
            divisionCount = 0;
            saveAllFiles();
            return msg.channel.send("⚠️ اكتملت 10/10 تقسيمات ولكن لا توجد انتصارات مسجلة للتتويج.");
          }

          const topId = sorted[0][0];
          const topWins = sorted[0][1];
          const mention = `<@${topId}>`;
          const randomMsg = winnerMessages[Math.floor(Math.random() * winnerMessages.length)];
          const roleResult = await grantChampionRoles(msg.guild, topId);

          const embed = buildWinnerEmbed({
            userId: topId,
            bodyText: randomMsg,
            winsCount: topWins
          });

          const announceChannel = await client.channels.fetch(ANNOUNCE_CHANNEL).catch(() => null);
          if (announceChannel && announceChannel.isTextBased()) {
            await announceChannel.send({
              content: "@everyone",
              embeds: [embed],
              allowedMentions: { parse: ["everyone", "users"] }
            });

            await announceChannel.send({
              content: mention,
              allowedMentions: { users: [topId] }
            });
          }

          await sendResultsLog(client, {
            title: "🏆 لوق التتويج وتصفير الجولة",
            color: 0xffd700,
            fields: [
              { name: "المتوج", value: mention, inline: true },
              { name: "عدد الفوز", value: `${topWins}`, inline: true },
              {
                name: "الرولات الممنوحة",
                value: roleResult.granted.length ? roleResult.granted.join("، ") : "لا يوجد",
                inline: false
              },
              ...(roleResult.failed.length
                ? [{ name: "تعذر منحها", value: roleResult.failed.join("، "), inline: false }]
                : []),
              { name: "الحالة", value: "اكتملت 10/10 وتم تصفير الأسبوع والعداد", inline: false }
            ]
          });

          wins = {};
          divisionCount = 0;
          leaderboardMessageId = null;
          saveAllFiles();
        }

        return;
      }

      // 🔥 تسجيل الفوز
      let winnerId = null;
      const mentions = [...content.matchAll(/<@!?(\d+)>/g)];
      const hasWinnerKeyword = /(?:الفائز|الفايز)/i.test(content);

      if (hasWinnerKeyword && mentions.length > 0) {
        winnerId = mentions[mentions.length - 1][1];
      }

      if (!winnerId) return;

      const winnerMember = await msg.guild.members.fetch(winnerId).catch(() => null);
      const winner = winnerMember?.user || msg.mentions.users.get(winnerId);
      if (!winner) return;

      wins[winner.id] = (wins[winner.id] || 0) + 1;
      totalWins[winner.id] = (totalWins[winner.id] || 0) + 1;
      saveAllFiles();

      await msg.reply(`🏆 ${winner} فاز!`);
      await updateLeaderboard(msg.channel);

      await sendResultsLog(client, {
        title: "🏅 لوق تسجيل فوز تلقائي",
        color: 0x2ecc71,
        fields: [
          { name: "الفائز", value: `<@${winner.id}>`, inline: true },
          { name: "رصيد الأسبوع", value: `${wins[winner.id]}`, inline: true },
          { name: "الرصيد الكلي", value: `${totalWins[winner.id]}`, inline: true },
          { name: "الرسالة", value: `[رابط الرسالة](${msg.url})`, inline: false }
        ]
      });
    } catch (err) {
      console.error("[winsSystem] messageCreate error:", err.message);
    }
  });
}

module.exports = { initWinsSystem };
