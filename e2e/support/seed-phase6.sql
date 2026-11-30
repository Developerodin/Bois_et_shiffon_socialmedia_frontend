-- Re-runnable extra data for the e2e-final run on sma_e2e_1130 (throwaway). Fixed ids prefixed t2.
\set ws 'cmx2vqppe0001v6u81kw5mgnm'
\set br 'cmx2vqppl0005v6u82ko6sxav'
\set owner 'cmx2vqppb0000v6u8wdzvn2y4'
BEGIN;
DELETE FROM "ApprovalDecision" WHERE "contentItemId" LIKE 't2%';
DELETE FROM "PublicationAttempt" WHERE "contentItemId" LIKE 't2%';
DELETE FROM "QualityCheck" WHERE id LIKE 't2%';
DELETE FROM "ContentVersion" WHERE "contentItemId" LIKE 't2%';
DELETE FROM "ContentItem" WHERE id LIKE 't2%';
DELETE FROM "Campaign" WHERE id LIKE 't2%';
DELETE FROM "Product" WHERE id LIKE 't2%';
DELETE FROM "IntegrationConnection" WHERE id LIKE 't2%';
-- Two variants of one Shopify product page, and a different page whose handle starts the same (must not match).
INSERT INTO "Product" (id,"workspaceId","brandId",source,"externalId",title,url,"updatedAt") VALUES
 ('t2prodstoolA',:'ws',:'br','SHOPIFY','9001','Tabouret Oscar — Naturel','https://boisetchiffons.example/products/tabouret-oscar?variant=9001',now()),
 ('t2prodstoolB',:'ws',:'br','SHOPIFY','9002','Tabouret Oscar — Noir','https://boisetchiffons.example/products/tabouret-oscar?variant=9002',now()),
 ('t2prodstoolXL',:'ws',:'br','SHOPIFY','9100','Tabouret Oscar XL','https://boisetchiffons.example/products/tabouret-oscar-xl',now());
INSERT INTO "Campaign" (id,"workspaceId","brandId",name,"startsAt","endsAt","updatedAt") VALUES
 ('t2campnoel',:'ws',:'br','Noël en bois','2026-12-01','2026-12-31',now());
INSERT INTO "ContentItem" (id,"workspaceId","brandId",title,channel,status,"scheduledFor","productIds","campaignId","ownerId","updatedAt") VALUES
 ('t2postplanned1',:'ws',:'br','Le tabouret Oscar pour Noël','INSTAGRAM_POST','PLANNED','2026-12-10 09:00+00','{t2prodstoolA}','t2campnoel',:'owner',now()),
 ('t2postplanned2',:'ws',:'br','Tabouret XL en atelier','FACEBOOK_POST','PLANNED','2026-12-11 09:00+00','{t2prodstoolXL}',NULL,:'owner',now()),
 ('t2postsched',:'ws',:'br','Table Margaux, prête pour les fêtes','FACEBOOK_POST','SCHEDULED','2026-12-12 09:00+00','{cmx2vty19000cv6x4xdoiqddw}','t2campnoel',:'owner',now()),
 ('t2postblocked',:'ws',:'br','Commode Lucie — à revoir','INSTAGRAM_POST','BLOCKED','2026-12-14 09:00+00','{cmx2vty1e000gv6x4gp1sly6h}',NULL,:'owner',now()),
 ('t2postpin',:'ws',:'br','Épingle : banc en chêne','PINTEREST_PIN','AWAITING_APPROVAL',NULL,'{cmx2vty16000av6x439vms1ny}',NULL,:'owner',now());
INSERT INTO "ContentVersion" (id,"contentItemId",version,body,"createdBy") VALUES
 ('t2verpin','t2postpin',1,'{"hook":"","pinTitle":"Banc en chêne massif","caption":"Un banc en chêne pour l''entrée.","altText":"Banc en chêne","hashtags":[],"slides":[],"script":[]}','agent'),
 ('t2verblocked','t2postblocked',1,'{"hook":"","caption":"Commode Lucie","hashtags":[],"slides":[],"script":[],"pinTitle":"","altText":""}','agent');
INSERT INTO "QualityCheck" (id,"contentVersionId",overall,results) VALUES
 ('t2qcpin','t2verpin','PASS','[{"check":"Brand voice","status":"pass","note":"Calm and practical."},{"check":"Product accuracy","status":"pass","note":"Matches the product."}]');
-- A Pinterest account with no stored token: the server never calls Pinterest (accessToken refuses first); the browser
-- answers the board list and New board itself.
INSERT INTO "IntegrationConnection" (id,"workspaceId","brandId",provider,"externalAccountId","displayName",scopes,"encryptedCredentials","credentialKeyVersion",status,"connectedByUserId","updatedAt") VALUES
 ('t2connpin',:'ws',:'br','PINTEREST','t2-pin-acct','bc.pinterest (e2e)','{boards:read,pins:write}',NULL,1,'ACTIVE',:'owner',now());
-- workflow.spec and the wizard need ideas to plan: one shortlisted, one new (earlier runs mark them PLANNED).
UPDATE "Opportunity" SET status='SHORTLISTED' WHERE "brandId"=:'br' AND title='Entretien du chêne avant les fêtes';
UPDATE "Opportunity" SET status='NEW' WHERE "brandId"=:'br' AND title='Dans l''atelier : le hêtre';
COMMIT;
-- campaigns.spec picks this product by name.
INSERT INTO "Product" (id,"workspaceId","brandId",source,title,sku,price,currency,"inStock","updatedAt") VALUES
 ('t2prodjulia','cmx2vqppe0001v6u81kw5mgnm','cmx2vqppl0005v6u82ko6sxav','MANUAL','Chaise "Julia"','BC-200',149,'EUR',true,now())
ON CONFLICT (id) DO NOTHING;
