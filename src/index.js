import { Client, GatewayIntentBits, Collection } from 'discord.js';
import 'dotenv/config';
import './config/supabase.js';

import readyEvent from './events/ready.js';
import memberAddEvent from './events/guildMemberAdd.js';
import memberRemoveEvent from './events/guildMemberRemove.js';
import voiceStateEvent from './events/voiceStateUpdate.js';
import interactionEvent from './events/interactionCreate.js';

import adminCommand from './commands/admin.js';
import profileCommand from './commands/profile.js';
import embedCommand from './commands/embed.js';
import warnPanelCommand from './commands/warnpanel.js';
import editCommand from './commands/edit.js';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates
  ]
});

client.commands = new Collection();
client.commands.set(adminCommand.data.name, adminCommand);
client.commands.set(profileCommand.data.name, profileCommand);
client.commands.set(embedCommand.data.name, embedCommand);
client.commands.set(warnPanelCommand.data.name, warnPanelCommand);
client.commands.set(editCommand.data.name, editCommand);

client.once(readyEvent.name, (...args) => readyEvent.execute(...args, client));
client.on(memberAddEvent.name, (...args) => memberAddEvent.execute(...args, client));
client.on(memberRemoveEvent.name, (...args) => memberRemoveEvent.execute(...args, client));
client.on(voiceStateEvent.name, (...args) => voiceStateEvent.execute(...args, client));
client.on(interactionEvent.name, (...args) => interactionEvent.execute(...args, client));

client.login(process.env.DISCORD_TOKEN);
