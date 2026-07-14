const { 
    Client, 
    GatewayIntentBits, 
    Partials, 
    EmbedBuilder, 
    ActionRowBuilder, 
    ButtonBuilder, 
    ButtonStyle, 
    PermissionFlagsBits,
    ChannelType,
    REST,
    Routes,
    SlashCommandBuilder
} = require('discord.js');

// Initialisation du bot "EDeux Dev"
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildInvites,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ],
    partials: [Partials.Channel, Partials.Message]
});

const TOKEN = 'TON_BOT_TOKEN_ICI'; // Remplace par ton token Discord
const CLIENT_ID = 'TON_CLIENT_ID_ICI'; // Remplace par l'ID de ton bot

// Stockage temporaire des invitations pour détecter le recruteur
const invitesTracker = new Map();
// Simule une base de données pour les invitations et configurations (À remplacer par SQLite ou MongoDB pour de la production)
const db = {
    welcomeChannel: null,
    invitesCount: {} // Structure: { userId: { joined: 0, left: 0, fake: 0 } }
};

// Fonction utilitaire pour récupérer toutes les invitations d'un serveur
const cacheInvites = async (guild) => {
    try {
        const invites = await guild.invites.fetch();
        const codeMap = new Map();
        invites.forEach(inv => codeMap.set(inv.code, inv.uses));
        invitesTracker.set(guild.id, codeMap);
    } catch (err) {
        console.log(`Impossible de lire les invitations pour le serveur ${guild.name}`);
    }
};

client.once('ready', async () => {
    console.log(`🤖 Le bot ${client.user.tag} (EDeux Dev) est en ligne !`);
    
    // Charger les invitations de tous les serveurs au démarrage
    client.guilds.cache.forEach(async (guild) => {
        await cacheInvites(guild);
    });

    // Enregistrement des commandes Slash
    const commands = [
        new SlashCommandBuilder()
            .setName('help')
            .setDescription('Affiche la liste des commandes de EDeux Dev.'),
            
        new SlashCommandBuilder()
            .setName('invite')
            .setDescription('Affiche votre nombre d\'invitations.'),
            
        new SlashCommandBuilder()
            .setName('leaderboard')
            .setDescription('Affiche le classement des meilleurs recruteurs du serveur.'),
            
        new SlashCommandBuilder()
            .setName('setup-welcome')
            .setDescription('Configure le salon des messages de bienvenue.')
            .addChannelOption(option => 
                option.setName('salon')
                    .setDescription('Le salon de bienvenue')
                    .setRequired(true)
                    .addChannelTypes(ChannelType.GuildText)),

        new SlashCommandBuilder()
            .setName('setup-tickets')
            .setDescription('Envoie le panel de création de tickets.')
    ].map(command => command.toJSON());

    const rest = new REST({ version: '10' }).setToken(TOKEN);

    try {
        console.log('Début du rafraîchissement des commandes slash...');
        await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
        console.log('Commandes slash enregistrées avec succès !');
    } catch (error) {
        console.error(error);
    }
});

// Suivi des nouvelles invitations créées ou supprimées
client.on('inviteCreate', async (invite) => {
    const guildInvites = invitesTracker.get(invite.guild.id) || new Map();
    guildInvites.set(invite.code, invite.uses);
    invitesTracker.set(invite.guild.id, guildInvites);
});

// Événement : Nouveau membre rejoint
client.on('guildMemberAdd', async (member) => {
    const guild = member.guild;
    const oldInvites = invitesTracker.get(guild.id);
    let inviterUser = null;

    try {
        const newInvites = await guild.invites.fetch();
        invitesTracker.set(guild.id, new Map(newInvites.map(inv => [inv.code, inv.uses])));

        if (oldInvites) {
            const usedInvite = newInvites.find(inv => inv.uses > (oldInvites.get(inv.code) || 0));
            if (usedInvite) {
                inviterUser = usedInvite.inviter;
                
                // Enregistrer l'invitation dans notre base de données temporaire
                if (!db.invitesCount[inviterUser.id]) {
                    db.invitesCount[inviterUser.id] = { joined: 0 };
                }
                db.invitesCount[inviterUser.id].joined += 1;
            }
        }
    } catch (err) {
        console.error('Erreur lors du calcul de l\'invitation :', err);
    }

    // Si le salon de bienvenue est configuré
    if (db.welcomeChannel) {
        const channel = guild.channels.cache.get(db.welcomeChannel);
        if (channel) {
            const welcomeEmbed = new EmbedBuilder()
                .setColor('#5865F2')
                .setTitle('👋 Bienvenue sur le serveur !')
                .setDescription(`Bienvenue à toi ${member} !`)
                .addFields({
                    name: 'Invité par :',
                    value: inviterUser ? `${inviterUser.username} (invitations : ${db.invitesCount[inviterUser.id]?.joined || 1})` : 'Inconnu (ou via une Vanité URL/Intégration)'
                })
                .setThumbnail(member.user.displayAvatarURL())
                .setTimestamp();

            channel.send({ embeds: [welcomeEmbed] });
        }
    }
});

// Événement : Interactions (Commandes Slash & Boutons)
client.on('interactionCreate', async (interaction) => {
    if (interaction.isChatInputCommand()) {
        const { commandName } = interaction;

        // Commande /help
        if (commandName === 'help') {
            const helpEmbed = new EmbedBuilder()
                .setColor('#5865F2')
                .setTitle('📚 Menu d\'aide de EDeux Dev')
                .setDescription('Voici la liste des commandes disponibles sur le bot :')
                .addFields(
                    { name: '`/help`', value: 'Affiche cette liste d\'aide.' },
                    { name: '`/invite`', value: 'Permet de voir combien de personnes tu as invitées.' },
                    { name: '`/leaderboard`', value: 'Affiche les membres qui ont le plus invité.' },
                    { name: '`/setup-welcome`', value: 'Permet de configurer le salon des messages de bienvenue.' },
                    { name: '`/setup-tickets`', value: 'Génère le panel de tickets avec son bouton interactif.' }
                )
                .setFooter({ text: 'EDeux Dev • Propulsé par discord.js' });

            return interaction.reply({ embeds: [helpEmbed] });
        }

        // Commande /invite
        if (commandName === 'invite') {
            const count = db.invitesCount[interaction.user.id]?.joined || 0;
            return interaction.reply({ content: `✉️ Tu as actuellement **${count}** invitation(s) valide(s) !` });
        }

        // Commande /leaderboard
        if (commandName === 'leaderboard') {
            const sorted = Object.entries(db.invitesCount)
                .map(([userId, stats]) => ({ userId, count: stats.joined }))
                .sort((a, b) => b.count - a.count)
                .slice(0, 10); // Top 10

            if (sorted.length === 0) {
                return interaction.reply({ content: 'Aucune invitation n\'a encore été enregistrée.' });
            }

            let leaderboardText = '';
            sorted.forEach((entry, index) => {
                leaderboardText += `**${index + 1}.** <@${entry.userId}> - **${entry.count}** invité(s)\n`;
            });

            const lbEmbed = new EmbedBuilder()
                .setColor('#FEE75C')
                .setTitle('🏆 Classement des Inviteurs')
                .setDescription(leaderboardText)
                .setTimestamp();

            return interaction.reply({ embeds: [lbEmbed] });
        }

        // Commande /setup-welcome
        if (commandName === 'setup-welcome') {
            const channel = interaction.options.getChannel('salon');
            db.welcomeChannel = channel.id;
            return interaction.reply({ content: `✅ Le salon de bienvenue a bien été configuré sur ${channel} !`, ephemeral: true });
        }

        // Commande /setup-tickets
        if (commandName === 'setup-tickets') {
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('create_ticket')
                    .setLabel('📩 Ouvrir un ticket')
                    .setStyle(ButtonStyle.Primary)
            );

            const ticketEmbed = new EmbedBuilder()
                .setColor('#57F287')
                .setTitle('Support & Tickets')
                .setDescription('Besoin d\'aide ? Cliquez sur le bouton ci-dessous pour ouvrir un ticket et entrer en contact avec notre équipe.')
                .setFooter({ text: 'EDeux Dev support system' });

            await interaction.reply({ content: 'Le panel de ticket a été envoyé avec succès.', ephemeral: true });
            return interaction.channel.send({ embeds: [ticketEmbed], components: [row] });
        }
    }

    // Gestion de la création de ticket (Bouton cliqué)
    if (interaction.isButton()) {
        if (interaction.customId === 'create_ticket') {
            const guild = interaction.guild;
            
            // Éviter qu'un utilisateur n'ouvre plusieurs tickets
            const channelName = `ticket-${interaction.user.username.toLowerCase()}`;
            const existingChannel = guild.channels.cache.find(c => c.name === channelName);
            
            if (existingChannel) {
                return interaction.reply({ content: `❌ Tu as déjà un ticket ouvert ici : ${existingChannel}`, ephemeral: true });
            }

            // Création du salon de ticket privé
            const ticketChannel = await guild.channels.create({
                name: channelName,
                type: ChannelType.GuildText,
                permissionOverwrites: [
                    {
                        id: guild.roles.everyone.id,
                        deny: [PermissionFlagsBits.ViewChannel], // Masquer à tout le monde
                    },
                    {
                        id: interaction.user.id,
                        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory], // Autoriser l'auteur
                    }
                ],
            });

            const closeRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('close_ticket')
                    .setLabel('🔒 Fermer le ticket')
                    .setStyle(ButtonStyle.Danger)
            );

            const welcomeTicketEmbed = new EmbedBuilder()
                .setColor('#5865F2')
                .setTitle('🎟️ Ticket créé !')
                .setDescription(`Bonjour ${interaction.user}, pose ta question ici. Un membre du staff va s'occuper de toi sous peu.\n\nClique sur le bouton ci-dessous pour fermer ce ticket.`)
                .setTimestamp();

            await ticketChannel.send({ content: `${interaction.user} | Staff`, embeds: [welcomeTicketEmbed], components: [closeRow] });
            return interaction.reply({ content: `✅ Votre ticket a été créé : ${ticketChannel}`, ephemeral: true });
        }

        // Fermer le ticket
        if (interaction.customId === 'close_ticket') {
            await interaction.reply({ content: 'Fermeture du ticket dans 5 secondes...' });
            setTimeout(() => {
                interaction.channel.delete().catch(() => {});
            }, 5000);
        }
    }
});

client.login(TOKEN);
