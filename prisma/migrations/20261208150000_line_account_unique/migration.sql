-- One provider account id belongs to one user, and each user has at most one LINE login.
CREATE UNIQUE INDEX "auth_accounts_provider_account_key" ON "auth_accounts" ("provider_id", "account_id");

CREATE UNIQUE INDEX "auth_accounts_one_line_per_user" ON "auth_accounts" ("user_id") WHERE "provider_id" = 'line';
