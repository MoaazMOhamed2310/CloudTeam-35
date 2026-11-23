// Damage photos in Amazon S3 (owner: Mayan)
// The bucket name comes from PHOTO_BUCKET. The bucket is private: photos are only
// read back through GET /api/damage-reports/:id/photo, after the login and owner checks.
// No keys in the code: on Lambda the IAM role gives permission, on the laptop the AWS profile does.
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');

let client = null;
function s3() {
  if (!client) {
    client = new S3Client({ forcePathStyle: true });   // bucket in the path, works on Floci and on AWS
  }
  return client;
}

function isEnabled() {
  return Boolean(process.env.PHOTO_BUCKET);
}

async function savePhoto(key, buffer, contentType) {
  await s3().send(new PutObjectCommand({
    Bucket: process.env.PHOTO_BUCKET,
    Key: key,
    Body: buffer,
    ContentType: contentType,
    ServerSideEncryption: 'AES256'
  }));
}

async function readPhoto(key) {
  const result = await s3().send(new GetObjectCommand({ Bucket: process.env.PHOTO_BUCKET, Key: key }));
  const bytes = Buffer.from(await result.Body.transformToByteArray());
  return { contentType: result.ContentType, data: bytes.toString('base64') };
}

module.exports = { isEnabled, savePhoto, readPhoto };
