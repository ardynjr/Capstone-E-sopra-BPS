const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ForumMessage = sequelize.define('ForumMessage', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    defaultValue: () => require('uuid').v4(),
  },
  channel_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
  },
  user_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
  },
  content: {
    type: DataTypes.TEXT('long'),
    allowNull: false,
    defaultValue: '',
  },
  reply_to_id: {
    type: DataTypes.STRING(36),
    allowNull: true,
  },
  sop_id: {
    type: DataTypes.STRING(36),
    allowNull: true,
  },
  attachment_id: {
    type: DataTypes.STRING(36),
    allowNull: true,
  },
  attachment_name: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  attachment_mime: {
    type: DataTypes.STRING(120),
    allowNull: true,
  },
  attachment_size: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  is_edited: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  edited_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  is_deleted: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
}, {
  tableName: 'forum_messages',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { fields: ['channel_id', 'created_at'] },
    { fields: ['user_id'] },
  ],
  charset: 'utf8mb4',
  collate: 'utf8mb4_unicode_ci',
});

module.exports = ForumMessage;
