const sequelize = require('../config/database');
const User = require('./User');
const SOPDocument = require('./SOPDocument');
const SOPRevision = require('./SOPRevision');
const ActivityLog = require('./ActivityLog');
const SOPAiIndex = require('./SOPAiIndex');
const AIChatSession = require('./AIChatSession');
const AIChatMessage = require('./AIChatMessage');
const ForumChannel = require('./ForumChannel');
const ForumMessage = require('./ForumMessage');
const ForumAttachment = require('./ForumAttachment');
const ForumReadState = require('./ForumReadState');
const DasarHukumTemplate = require('./DasarHukumTemplate');

// Asosiasi SOPDocument <-> SOPRevision
SOPDocument.hasMany(SOPRevision, { foreignKey: 'sop_id', as: 'revisions', onDelete: 'CASCADE' });
SOPRevision.belongsTo(SOPDocument, { foreignKey: 'sop_id', as: 'sop' });

// Asosiasi SOPDocument <-> SOPAiIndex
SOPDocument.hasOne(SOPAiIndex, { foreignKey: 'sop_id', as: 'aiIndex', onDelete: 'CASCADE' });
SOPAiIndex.belongsTo(SOPDocument, { foreignKey: 'sop_id', as: 'sop' });

// Asosiasi SOPDocument <-> User
SOPDocument.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
SOPDocument.belongsTo(User, { foreignKey: 'approved_by', as: 'approver' });
SOPDocument.belongsTo(User, { foreignKey: 'updated_by', as: 'updater' });

// Asosiasi SOPRevision <-> User
SOPRevision.belongsTo(User, { foreignKey: 'revised_by', as: 'reviser' });
SOPRevision.belongsTo(User, { foreignKey: 'reviewed_by', as: 'reviewer' });

// Asosiasi ActivityLog <-> User & SOPDocument
ActivityLog.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
ActivityLog.belongsTo(SOPDocument, { foreignKey: 'sop_id', as: 'sop' });

// Asosiasi AIChatSession & AIChatMessage
User.hasMany(AIChatSession, { foreignKey: 'user_id', as: 'aiChatSessions', onDelete: 'CASCADE' });
AIChatSession.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
AIChatSession.hasMany(AIChatMessage, { foreignKey: 'session_id', as: 'messages', onDelete: 'CASCADE' });
AIChatMessage.belongsTo(AIChatSession, { foreignKey: 'session_id', as: 'session' });

// Asosiasi Chat Forum
ForumChannel.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
ForumChannel.hasMany(ForumMessage, { foreignKey: 'channel_id', as: 'messages', onDelete: 'CASCADE' });
ForumMessage.belongsTo(ForumChannel, { foreignKey: 'channel_id', as: 'channel' });
ForumMessage.belongsTo(User, { foreignKey: 'user_id', as: 'sender' });
ForumMessage.belongsTo(ForumMessage, { foreignKey: 'reply_to_id', as: 'replyTo' });
ForumMessage.belongsTo(SOPDocument, { foreignKey: 'sop_id', as: 'sop' });
ForumReadState.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
ForumReadState.belongsTo(ForumChannel, { foreignKey: 'channel_id', as: 'channel' });
DasarHukumTemplate.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });

module.exports = {
  sequelize,
  User,
  SOPDocument,
  SOPRevision,
  ActivityLog,
  SOPAiIndex,
  AIChatSession,
  AIChatMessage,
  ForumChannel,
  ForumMessage,
  ForumAttachment,
  ForumReadState,
  DasarHukumTemplate,
};

