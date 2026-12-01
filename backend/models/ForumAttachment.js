const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ForumAttachment = sequelize.define('ForumAttachment', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    defaultValue: () => require('uuid').v4(),
  },
  uploader_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
  },
  channel_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
  },
  original_name: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  mime_type: {
    type: DataTypes.STRING(120),
    allowNull: false,
  },
  file_size: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  file_data: {
    type: DataTypes.BLOB('long'),
    allowNull: false,
  },
}, {
  tableName: 'forum_attachments',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false,
  charset: 'utf8mb4',
  collate: 'utf8mb4_unicode_ci',
});

module.exports = ForumAttachment;
