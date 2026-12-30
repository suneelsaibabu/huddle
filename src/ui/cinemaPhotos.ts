// Film photos shown for a movie with no poster: free under the Unsplash License (unsplash.com/license), which allows
// use in apps. Credits are kept here and shown on the Licences page. Never posters, logos or faces of real people.
export const cinemaPhotos = [
  { image: require('../../assets/cinema/cinema-1.jpg'), by: 'Kriss Films', page: 'https://unsplash.com/photos/I8OoRxdxCqk' },
  { image: require('../../assets/cinema/cinema-2.jpg'), by: 'Huong Do', page: 'https://unsplash.com/photos/LP24lfRFKis' },
  { image: require('../../assets/cinema/cinema-3.jpg'), by: 'Kyle Loftus', page: 'https://unsplash.com/photos/6oLabfCwBME' },
  { image: require('../../assets/cinema/cinema-4.jpg'), by: 'Marcos Rocha', page: 'https://unsplash.com/photos/-5ZpILiiOgM' },
  { image: require('../../assets/cinema/cinema-5.jpg'), by: 'Jeremy Yap', page: 'https://unsplash.com/photos/J39X2xX_8CQ' },
  { image: require('../../assets/cinema/cinema-6.jpg'), by: 'Noom Peerapong', page: 'https://unsplash.com/photos/2uwFEAGUm6E' },
  { image: require('../../assets/cinema/cinema-7.jpg'), by: 'Jason Dent', page: 'https://unsplash.com/photos/SnXIF8_2oPw' },
  { image: require('../../assets/cinema/cinema-8.jpg'), by: 'Rafi Mohammed', page: 'https://unsplash.com/photos/L70rE9UChmI' },
  { image: require('../../assets/cinema/cinema-9.jpg'), by: 'Rob Laughter', page: 'https://unsplash.com/photos/WW1jsInXgwM' },
  { image: require('../../assets/cinema/cinema-10.jpg'), by: 'Jake Hills', page: 'https://unsplash.com/photos/23LET4Hxj_U' },
];

/** The same photo for the same movie every time, spread across the ten. */
export const cinemaPhotoFor = (key: string) => {
  let sum = 0;
  for (const letter of key) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0;
  return cinemaPhotos[sum % cinemaPhotos.length]!;
};
