import https from 'https';

const url = 'https://apipikagames.vercel.app/rifas';

https.get(url, (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    console.log('Status:', res.statusCode);
    console.log('Headers:', JSON.stringify(res.headers, null, 2));
    console.log('Body:', data.substring(0, 2000));
  });
}).on('error', err => {
  console.error('Error:', err.message);
});
