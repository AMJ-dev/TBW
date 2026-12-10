-- Short descriptions help administrators explain the purpose of each access group.
ALTER TABLE `access_groups`
  ADD COLUMN `description` varchar(500) NOT NULL DEFAULT '' AFTER `name`;
